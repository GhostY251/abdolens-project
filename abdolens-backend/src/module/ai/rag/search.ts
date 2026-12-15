import type { Disease } from "../../../../generated/prisma/enums.js";
import { getChunkStore } from "./vectorStore.js";

// SEARCH = "which stored chunks read most like this text?"
// The text is embedded (turned into numbers) and the database returns the closest chunks.

export type ChunkHit = {
  caseId: string;
  disease: Disease;
  split: string | null;
  hadmId: string;
  score: number; // similarity: 1 = identical, higher = closer
  text: string;
};

export type SearchOptions = {
  k?: number; // how many chunks to bring back (default 10)
  splits?: string[]; // only look inside these dataset splits, e.g. ["train", "val"] (default: everything)
};

export async function searchChunks(text: string, options: SearchOptions = {}): Promise<ChunkHit[]> {
  const filter = options.splits ? { split: { in: options.splits } } : undefined;
  const results = await getChunkStore().similaritySearchWithScore(text, options.k ?? 10, filter);
  return results.map(([document, score]) => ({
    caseId: String(document.metadata.caseId),
    disease: document.metadata.disease as Disease,
    split: typeof document.metadata.split === "string" ? document.metadata.split : null,
    hadmId: String(document.metadata.hadmId ?? ""),
    score,
    text: document.pageContent,
  }));
}


export type SimilarCase = {
  caseId: string;
  disease: Disease;
  hadmId: string;
  score: number; // the best similarity any of its chunks reached
  bestText: string; // the chunk that matched best
};

// Many chunk hits -> the most similar CASES. A case hit by several chunks counts once.
export function bestCases(hits: ChunkHit[], limit = 15): SimilarCase[] {
  const byCase = new Map<string, SimilarCase>();
  for (const hit of hits) {
    const current = byCase.get(hit.caseId);
    if (!current || hit.score > current.score) {
      byCase.set(hit.caseId, {
        caseId: hit.caseId,
        disease: hit.disease,
        hadmId: hit.hadmId,
        score: hit.score,
        bestText: hit.text,
      });
    }
  }
  return [...byCase.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

// The similar cases vote for their own disease, each vote as strong as its similarity.
// Result: a share per disease, adding up to 1 (the diseases nobody voted for are left out).
export function diseaseVotes(cases: SimilarCase[]): Partial<Record<Disease, number>> {
  const totals: Partial<Record<Disease, number>> = {};
  let sum = 0;

  for (const found of cases) {
    totals[found.disease] = (totals[found.disease] ?? 0) + found.score;
    sum += found.score;
  }
  if (sum <= 0) return {};
  for (const disease of Object.keys(totals) as Disease[]) totals[disease] = totals[disease]! / sum;
  return totals;
}