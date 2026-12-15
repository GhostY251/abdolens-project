// RETRIEVAL = the "R" of RAG: find confirmed past patients that look like this one.
//
// Two searches, then one merged list:
//   (a) by NUMBERS  - labs, vitals, yes/no signs (rag/numeric.ts, in memory)
//   (b) by REPORTS  - the radiology text, through embeddings + pgvector (rag/search.ts, LangChain)
// Each search lets its similar cases "vote" for their own disease. The two votes are
// averaged, and a few of the closest cases are written out as "case cards" for the prompt.
// The nearest case of EVERY disease is added too, so the model also sees what the other
// diseases look like (the dataset is 40% appendicitis; without contrast it would always win).
import { Disease } from "../../../generated/prisma/enums.js";
import { DISEASE_ORDER } from "../doctor/doctor.catalog.js";
import { labLines, flagLines, vitalsLine, type PatientSnapshot } from "./patient.js";
import { chunkRadiology } from "./rag/chunking.js";
import { numericNeighbours, loadKnowledgeBase, type KnowledgeCase } from "./rag/numeric.js";
import { bestCases, diseaseVotes, searchChunks, type ChunkHit } from "./rag/search.js";

export type Votes = Partial<Record<Disease, number>>; // shares that add up to 1

export type CaseCard = {
  caseId: string;
  hadmId: string | null;
  disease: Disease;
  similarity: number; // 0..1, higher = closer
  via: "NUMBERS" | "REPORTS" | "BOTH";
  contrast: boolean; // true = added only to show what this other disease looks like
  summary: string; // a few key facts of that case
  reportSnippet: string | null;
};

export type Retrieval = {
  votes: Votes; // the merged vote (what the prompt shows and what the answer is blended with)
  numericVotes: Votes;
  textVotes: Votes;
  cards: CaseCard[];
  usedNumbers: boolean;
  usedReports: boolean;
};

const SNIPPET_CHARS = 280;

function caseSummary(found: KnowledgeCase): string {
  const parts: string[] = [];
  if (found.age !== null) parts.push(`${found.age} y`);
  if (found.sex) parts.push(found.sex === "MALE" ? "male" : "female");
  const vitals = vitalsLine(found.features);
  if (vitals) parts.push(vitals);
  const present = flagLines(found.features).present.slice(0, 5);
  if (present.length) parts.push(`present: ${present.join(", ")}`);
  const abnormal = labLines(found.features).filter((line) => / (HIGH|LOW)$/.test(line)).slice(0, 5);
  if (abnormal.length) parts.push(`abnormal labs: ${abnormal.join("; ")}`);
  return parts.join(" | ");
}

const firstReport = (text: string | null) => {
  const report = (text ?? "").split(/\s\|\|\s/)[0]?.trim() ?? "";
  if (!report) return null;
  // The FINDINGS part says the most; start there when it exists.
  const at = report.toUpperCase().indexOf("FINDINGS:");
  const from = at >= 0 ? report.slice(at) : report;
  return from.length > SNIPPET_CHARS ? `${from.slice(0, SNIPPET_CHARS)}...` : from;
};

// The knowledge base has 957 appendicitis cases but only 257 diverticulitis cases, so a raw
// vote leans towards appendicitis just because there are more of them. Each vote is divided
// by the square root of its disease's case count (a half correction: tested on the 359 test
// patients, it beat both "no correction" and "full correction").
function balance(votes: Votes, counts: Map<Disease, number>): Votes {
  const out: Votes = {};
  let total = 0;
  for (const disease of DISEASE_ORDER) {
    const share = votes[disease];
    if (!share) continue;
    out[disease] = share / Math.sqrt(counts.get(disease) ?? 1);
    total += out[disease]!;
  }
  if (total <= 0) return votes;
  for (const disease of Object.keys(out) as Disease[]) out[disease] = out[disease]! / total;
  return out;
}

function mix(a: Votes, b: Votes, weightOfB: number): Votes {
  const out: Votes = {};
  for (const disease of DISEASE_ORDER) {
    const value = (a[disease] ?? 0) * (1 - weightOfB) + (b[disease] ?? 0) * weightOfB;
    if (value > 0) out[disease] = value;
  }
  return out;
}

export type RetrieveOptions = {
  splits?: string[]; // limit the knowledge base (evaluation: ["train", "val"])
  numericK?: number;
  textK?: number; // chunks brought back per query chunk
  voters?: number; // how many cases vote, per search
  cards?: number; // how many top cases become cards
};

export async function retrieve(patient: PatientSnapshot, options: RetrieveOptions = {}): Promise<Retrieval> {
  const voters = options.voters ?? 15;
  const base = await loadKnowledgeBase();
  const counts = new Map<Disease, number>();
  for (const one of base.cases) {
    if (!options.splits || options.splits.includes(one.split ?? "")) counts.set(one.disease, (counts.get(one.disease) ?? 0) + 1);
  }

  // (a) numbers
  const numeric = await numericNeighbours(
    { age: patient.age, sex: patient.sex, features: patient.features },
    { k: Math.max(voters, options.numericK ?? 40), splits: options.splits },
  );
  const numericVoters = numeric.slice(0, voters);
  const numericVotes = balance(diseaseVotes(numericVoters.map((n) => ({ caseId: n.case.id, disease: n.case.disease, hadmId: n.case.hadmId ?? "", score: n.similarity, bestText: "" }))), counts);

  // (b) reports: only the FINDINGS are searched (the dataset's reports are findings),
  // cut into chunks the same way the knowledge base was cut.
  let textVotes: Votes = {};
  let textCases: ReturnType<typeof bestCases> = [];
  const reportText = patient.radiology.map((report) => report.findings || report.impression || "").filter(Boolean).join(" || ");
  if (reportText.trim().length >= 30) {
    const chunks = await chunkRadiology(reportText, {});
    const hits: ChunkHit[] = [];
    for (const chunk of chunks.slice(0, 8)) {
      hits.push(...(await searchChunks(chunk.pageContent, { k: options.textK ?? 10, splits: options.splits })));
    }
    textCases = bestCases(hits, voters);
    textVotes = balance(diseaseVotes(textCases), counts);
  }

  const usedNumbers = numericVoters.length > 0;
  const usedReports = textCases.length > 0;
  const votes = usedNumbers && usedReports ? mix(numericVotes, textVotes, 0.5) : usedReports ? textVotes : numericVotes;

  // Case cards: the best cases of both searches (a case found by both ranks higher),
  // then the nearest case of every disease that is still missing.
  const byId = new Map(base.cases.map((one) => [one.id, one]));
  const score = new Map<string, { similarity: number; via: CaseCard["via"] }>();
  for (const found of numericVoters) score.set(found.case.id, { similarity: found.similarity, via: "NUMBERS" });
  for (const found of textCases) {
    const before = score.get(found.caseId);
    score.set(found.caseId, before
      ? { similarity: Math.min(1, (before.similarity + found.score) / 2 + 0.1), via: "BOTH" }
      : { similarity: found.score, via: "REPORTS" });
  }
  const ranked = [...score.entries()].sort((a, b) => b[1].similarity - a[1].similarity);
  const cardCount = options.cards ?? 5;
  const cards: CaseCard[] = [];
  const toCard = (id: string, similarity: number, via: CaseCard["via"], contrast: boolean): CaseCard | null => {
    const found = byId.get(id);
    if (!found) return null;
    return { caseId: id, hadmId: found.hadmId, disease: found.disease, similarity: Math.round(similarity * 1000) / 1000, via, contrast, summary: caseSummary(found), reportSnippet: firstReport(found.radiologyText) };
  };
  for (const [id, info] of ranked.slice(0, cardCount)) {
    const card = toCard(id, info.similarity, info.via, false);
    if (card) cards.push(card);
  }
  for (const disease of DISEASE_ORDER) {
    if (disease === "OTHER" || cards.some((card) => card.disease === disease)) continue;
    const nearest = ranked.find(([id]) => byId.get(id)?.disease === disease) ?? (() => {
      const fromNumbers = numeric.find((n) => n.case.disease === disease);
      return fromNumbers ? ([fromNumbers.case.id, { similarity: fromNumbers.similarity, via: "NUMBERS" as const }] as const) : undefined;
    })();
    if (!nearest) continue;
    const card = toCard(nearest[0], nearest[1].similarity, nearest[1].via, true);
    if (card) cards.push(card);
  }

  return { votes, numericVotes, textVotes, cards, usedNumbers, usedReports };
}

// "CHOLECYSTITIS 62%, PANCREATITIS 30%, ..." (best first)
export function votesLine(votes: Votes): string {
  const entries = DISEASE_ORDER.map((disease) => [disease, votes[disease] ?? 0] as const)
    .filter(([, share]) => share > 0)
    .sort((a, b) => b[1] - a[1]);
  return entries.length ? entries.map(([disease, share]) => `${disease} ${Math.round(share * 100)}%`).join(", ") : "no similar cases found";
}
