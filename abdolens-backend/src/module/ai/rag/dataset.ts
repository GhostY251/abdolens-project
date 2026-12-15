import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import { Disease, Sex } from "../../../../generated/prisma/enums.js";
import { datasetFeatures, type CaseFeatures } from "./features.js";
import { splitReports } from "./text.js";

// Reader for the global dataset (global_abdominal_dataset.csv).
//   source_tier A = 2,400 full cases: radiology reports + one confirmed disease (what we use)
//   source_tier B = 71,812 patients with labs only (not used yet)

// The four "curated" label columns, one per disease. Exactly one of them is 1 for a full case.
const DISEASE_COLUMNS: [column: string, disease: Disease][] = [
  ["cdm_cholecystitis", Disease.CHOLECYSTITIS],
  ["cdm_pancreatitis", Disease.PANCREATITIS],
  ["cdm_appendicitis", Disease.APPENDICITIS],
  ["cdm_diverticulitis", Disease.DIVERTICULITIS],
];

// Streams the big file row by row (it is 51 MB, so it is never loaded whole) and gives back
// the full cases only.
export async function* readFullCases(csvPath: string): AsyncGenerator<Record<string, string>> {
  const parser = createReadStream(csvPath).pipe(
    parse({ columns: true, skip_empty_lines: true, relax_column_count: true, bom: true }),
  );
  for await (const row of parser as AsyncIterable<Record<string, string>>) {
    if (row.source_tier === "A") yield row;
  }
}

export type DatasetCase = {
  hadmId: string; // the dataset's own visit id
  subjectId: string | null;

  split: string | null; // train / val / test
  disease: Disease;
  age: number | null;
  sex: Sex | null;
  features: CaseFeatures;
  radiologyText: string; // cleaned reports, glued with " || "
  radExamNames: string | null;
};

// One dataset row -> one case, or null when the row cannot be trusted
// (no visit id, or not exactly one confirmed disease).
export function rowToCase(row: Record<string, string>): DatasetCase | null {
  const hadmId = row.hadm_id?.trim();
  if (!hadmId) return null;

  const diseases = DISEASE_COLUMNS.filter(([column]) => Number(row[column]) === 1).map(([, disease]) => disease);
  if (diseases.length !== 1) return null;

  const ageNumber = Number(row.age);
  const gender = (row.gender ?? "").trim().toUpperCase();

  return {
    hadmId,
    subjectId: row.subject_id?.trim() || null,
    split: row.split?.trim() || null,
    disease: diseases[0]!,
    age: row.age?.trim() && Number.isFinite(ageNumber) ? Math.round(ageNumber) : null,
    sex: gender.startsWith("M") ? Sex.MALE : gender.startsWith("F") ? Sex.FEMALE : null,
    features: datasetFeatures(row),
    radiologyText: splitReports(row.text_radiology ?? "").join(" || "),
    radExamNames: row.rad_exam_names?.trim().slice(0, 400) || null,
  };

}