import { LAB_CATALOG } from "../../lab/lab.catalog.js";

// The NUMBERS the AI compares between patients. They need no embedding: a lab value is already
// a number. Every name below is a dataset column, so a dataset patient and a live patient are
// described with exactly the same names.

// The 26 lab tests of our catalog. In the dataset the first result of each test is the
// column `<name>_first` (the min/max columns can hold values from later in the stay, so
// they are not used for the search).
export const LAB_FEATURES: string[] = Object.values(LAB_CATALOG).map((test) => test.dataset);

// Vital signs and body size. vs_fever is 0/1.
export const VITAL_FEATURES = [
  "vs_temp_c",
  "vs_hr",
  "vs_rr",
  "vs_spo2",
  "vs_sbp",
  "vs_dbp",
  "vs_pain_score",
  "vs_fever",
  "omr_bmi",
] as const;

// Yes/no signs found on the physical exam (1 = present, 0 = written as absent).
export const EXAM_FLAGS = [
  "exam_abd_tenderness",
  "exam_tender_rlq",
  "exam_tender_ruq",
  "exam_tender_luq",
  "exam_tender_llq",
  "exam_tender_epigastric",

  "exam_tender_suprapubic",
  "exam_guarding",
  "exam_rebound",
  "exam_peritoneal_signs",
  "exam_murphy_sign",
  "exam_distension",
  "exam_abd_mass",
  "exam_hernia",
  "exam_abd_soft",
  "exam_jaundice",
  "exam_cva_tenderness",
] as const;

// Yes/no symptoms from the story the patient told.
export const SYMPTOM_FLAGS = [
  "hpi_abdominal_pain",
  "hpi_rlq_pain",
  "hpi_ruq_pain",
  "hpi_llq_pain",
  "hpi_epigastric_pain",
  "hpi_nausea",
  "hpi_vomiting",
  "hpi_diarrhea",
  "hpi_constipation",
  "hpi_fever_chills",
  "hpi_anorexia",
  "hpi_hematemesis",
  "hpi_melena_hematochezia",
  "hpi_jaundice",
  "hpi_back_pain_radiation",
] as const;


// name -> number. A sign that was never mentioned is simply NOT in the object (missing is
// not the same as "no"): the search only compares what both patients have.
export type CaseFeatures = Record<string, number>;

function toNumber(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// One dataset row (every value is text) -> the numbers we keep for that patient.
export function datasetFeatures(row: Record<string, string>): CaseFeatures {
  const features: CaseFeatures = {};
  const put = (name: string, column: string) => {
    const value = toNumber(row[column]);
    if (value !== null) features[name] = value;
  };
  for (const lab of LAB_FEATURES) put(lab, `${lab}_first`);
  for (const name of [...VITAL_FEATURES, ...EXAM_FLAGS, ...SYMPTOM_FLAGS]) put(name, name);
  return features;
}