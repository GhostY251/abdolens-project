// NUMERIC NEIGHBOURS = "which past patients have numbers like this one?"
//
// Labs, vitals and yes/no signs are already numbers, so they need no embedding and no
// vector database: the 2,400 knowledge-base cases fit easily in memory and are compared
// directly in Node (a few milliseconds per search).
//
// How two patients are compared:
//   1. every number is put on the same scale (z-score: how many "typical spreads" away from
//      the average). Lab values are log-transformed first, because a lipase of 3,000 should
//      not count 100 times more than a lipase of 30.
//   2. a number that is not known sits at the average (z = 0), so it does not decide anything.
//      But WHICH lab tests were done is compared too ("ordered:<test>"): the lab only runs
//      what the doctor ordered, and that choice already says what the doctor suspected.
//   3. distance = weighted average of the squared gaps; similarity = 1 / (1 + distance).
//   Yes/no signs: missing = "not mentioned" = 0 (see raw() below).
//   Tested on the 359 test patients (knowledge base = train + val, fake text search):
//   similar-case vote alone = 79% top-1 with all data, 76% after labs, 69% after the exam only.
import type { Disease, Sex } from "../../../../generated/prisma/enums.js";
import { prisma } from "../../../lib/prisma.js";
import { EXAM_FLAGS, LAB_FEATURES, SYMPTOM_FLAGS, VITAL_FEATURES, type CaseFeatures } from "./features.js";

const LAB_SET = new Set(LAB_FEATURES);
const FLAG_SET = new Set<string>([...EXAM_FLAGS, ...SYMPTOM_FLAGS]);
// "ordered:<lab>" = 1 when the test was done. WHICH tests the doctor ordered says a lot
// (nobody orders a lipase without thinking of the pancreas), so it is compared too.
const ORDERED = LAB_FEATURES.map((name) => `ordered:${name}`);
const ALL_NAMES = ["age", "male", ...LAB_FEATURES, ...ORDERED, ...VITAL_FEATURES, ...EXAM_FLAGS, ...SYMPTOM_FLAGS];

// How much each kind of number counts in the distance.
const WEIGHT = (name: string): number => (name.startsWith("ordered:") ? 0.5 : FLAG_SET.has(name) ? 0.6 : 1);

export type KnowledgeCase = {
  id: string;
  disease: Disease;
  split: string | null;
  hadmId: string | null;
  age: number | null;
  sex: Sex | null;
  features: CaseFeatures;
  radiologyText: string | null;
};

type Prepared = KnowledgeCase & { vector: Float64Array };

let cache: { loadedAt: number; cases: Prepared[]; names: string[]; mean: Float64Array; spread: Float64Array } | null = null;
const CACHE_MS = 10 * 60_000; // re-read the table every 10 minutes (new hospital cases may join later)

function raw(name: string, row: { age: number | null; sex: Sex | null; features: CaseFeatures }): number | undefined {
  if (name === "age") return row.age ?? undefined;
  if (name === "male") return row.sex === "MALE" ? 1 : row.sex === "FEMALE" ? 0 : undefined;
  if (name.startsWith("ordered:")) return row.features[name.slice(8)] !== undefined ? 1 : 0;
  // The dataset's yes/no signs were read out of the doctors' notes: a sign is there (1) when
  // the note mentions it, and simply missing otherwise (a written "no" is rare). So for these
  // columns "missing" means "not found" = 0, on both sides.
  if (FLAG_SET.has(name)) return row.features[name] ?? 0;
  const value = row.features[name];
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return LAB_SET.has(name) ? Math.log1p(Math.max(0, value)) : value;
}

export async function loadKnowledgeBase(force = false) {
  if (cache && !force && Date.now() - cache.loadedAt < CACHE_MS) return cache;
  const rows = await prisma.ragCase.findMany({
    select: { id: true, disease: true, split: true, datasetHadmId: true, age: true, sex: true, features: true, radiologyText: true },
  });
  const cases: KnowledgeCase[] = rows.map((row) => ({
    id: row.id,
    disease: row.disease,
    split: row.split,
    hadmId: row.datasetHadmId,
    age: row.age,
    sex: row.sex,
    features: (row.features ?? {}) as CaseFeatures,
    radiologyText: row.radiologyText,
  }));

  // Average and spread of every number, over the cases that have it.
  const names = ALL_NAMES;
  const mean = new Float64Array(names.length);
  const spread = new Float64Array(names.length).fill(1);
  names.forEach((name, index) => {
    const values = cases.map((one) => raw(name, one)).filter((value): value is number => value !== undefined);
    if (values.length < 10) return;
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length;
    mean[index] = average;
    spread[index] = Math.sqrt(variance) || 1;
  });

  const prepared: Prepared[] = cases.map((one) => ({ ...one, vector: toVector(one, names, mean, spread) }));
  cache = { loadedAt: Date.now(), cases: prepared, names, mean, spread };
  return cache;
}

// Every patient becomes the same list of numbers. A value that is not known is put at the
// average (z = 0): it neither pulls two patients together nor pushes them apart.
function toVector(row: { age: number | null; sex: Sex | null; features: CaseFeatures }, names: string[], mean: Float64Array, spread: Float64Array) {
  const vector = new Float64Array(names.length);
  names.forEach((name, index) => {
    const value = raw(name, row);
    // Clip at 4 spreads so one wild value cannot decide everything alone.
    vector[index] = value === undefined ? 0 : Math.max(-4, Math.min(4, (value - mean[index]!) / spread[index]!));
  });
  return vector;
}

const MIN_KNOWN = 3; // with fewer known numbers than this, the search is not worth doing

export type NumericNeighbour = { case: KnowledgeCase; similarity: number; shared: number };

export type NumericQuery = { age: number | null; sex: Sex | null; features: CaseFeatures };

// The k most similar knowledge-base cases. `splits` limits the search (the evaluation
// script hides the "test" patients from the search, so a patient never finds himself).
export async function numericNeighbours(query: NumericQuery, options: { k?: number; splits?: string[] } = {}): Promise<NumericNeighbour[]> {
  const base = await loadKnowledgeBase();
  const k = options.k ?? 15;
  const allowed = options.splits ? new Set(options.splits) : null;
  const known = Object.keys(query.features).length + (query.age !== null ? 1 : 0);
  if (known < MIN_KNOWN) return [];
  const q = toVector(query, base.names, base.mean, base.spread);
  // Only what is KNOWN about this patient is compared. "ordered:<test>" only counts when the
  // test WAS done: a live patient often has a short panel, and the tests nobody typed in
  // must not make him look like the dataset patients who had few tests.
  const weights = base.names.map((name) => {
    if (name.startsWith("ordered:")) return query.features[name.slice(8)] !== undefined ? WEIGHT(name) : 0;
    return raw(name, query) !== undefined ? WEIGHT(name) : 0;
  });
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0) || 1;

  const scored: NumericNeighbour[] = [];
  for (const candidate of base.cases) {
    if (allowed && !allowed.has(candidate.split ?? "")) continue;
    let sum = 0;
    for (let index = 0; index < q.length; index += 1) {
      const gap = q[index]! - candidate.vector[index]!;
      sum += weights[index]! * gap * gap;
    }
    const distance = Math.sqrt(sum / weightTotal);
    scored.push({ case: candidate, similarity: 1 / (1 + distance), shared: known });
  }
  return scored.sort((a, b) => b.similarity - a.similarity).slice(0, k);
}
