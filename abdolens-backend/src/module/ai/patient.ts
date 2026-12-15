// PATIENT SNAPSHOT = everything the AI is allowed to know about ONE patient, in ONE shape.
//
// Two places build it:
//   - loadAdmissionSnapshot(): a live patient of our hospital (nurse + lab + radiology records)
//   - datasetSnapshot():       a patient of the dataset (used by the evaluation script)
// Both describe the patient with the SAME dataset column names (features), so the
// similar-patient search compares like with like, and the prompt reads the same either way.
import type { AiStage, Disease, Sex } from "../../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { LAB_CATALOG } from "../lab/lab.catalog.js";
import { buildResultViews } from "../lab/lab.results.js";
import { examLabel } from "../radiology/radiology.catalog.js";
import { EXAM_FLAGS, LAB_FEATURES, SYMPTOM_FLAGS, type CaseFeatures } from "./rag/features.js";

export type PatientSnapshot = {
  stage: AiStage;
  age: number | null;
  sex: Sex | null;
  features: CaseFeatures; // dataset-named numbers, a missing key = not known
  complaint: string | null; // the nurse's chief complaint (live patients only)
  notes: string[]; // other free text the AI may read (the nurse's "other findings")
  radiology: { exam: string; findings: string; impression: string | null; conclusion: string | null }[];
};

// ---------------------------------------------------------------- readable names of the yes/no columns

export const FLAG_LABELS: Record<string, string> = {
  exam_abd_tenderness: "abdominal tenderness",
  exam_tender_rlq: "right lower quadrant tenderness",
  exam_tender_ruq: "right upper quadrant tenderness",
  exam_tender_luq: "left upper quadrant tenderness",
  exam_tender_llq: "left lower quadrant tenderness",
  exam_tender_epigastric: "epigastric tenderness",
  exam_tender_suprapubic: "suprapubic tenderness",
  exam_guarding: "guarding",
  exam_rebound: "rebound tenderness",
  exam_peritoneal_signs: "peritoneal signs",
  exam_murphy_sign: "Murphy's sign",
  exam_distension: "abdominal distension",
  exam_abd_mass: "abdominal mass",
  exam_hernia: "hernia",
  exam_abd_soft: "soft abdomen",
  exam_jaundice: "jaundice on exam",
  exam_cva_tenderness: "CVA (flank) tenderness",
  hpi_abdominal_pain: "abdominal pain",
  hpi_rlq_pain: "right lower quadrant pain",
  hpi_ruq_pain: "right upper quadrant pain",
  hpi_llq_pain: "left lower quadrant pain",
  hpi_epigastric_pain: "epigastric pain",
  hpi_nausea: "nausea",
  hpi_vomiting: "vomiting",
  hpi_diarrhea: "diarrhea",
  hpi_constipation: "constipation",
  hpi_fever_chills: "fever or chills",
  hpi_anorexia: "loss of appetite",
  hpi_hematemesis: "vomiting blood",
  hpi_melena_hematochezia: "blood in stool",
  hpi_jaundice: "yellow skin or eyes",
  hpi_back_pain_radiation: "pain going to the back",
};

// Dataset lab name ("lipase") -> our catalog entry (label, unit, normal range).
const LAB_BY_DATASET = new Map(Object.values(LAB_CATALOG).map((info) => [info.dataset, info]));

// ---------------------------------------------------------------- live patient

const STAGE_ORDER: Record<AiStage, number> = { PHYSICAL: 0, LAB: 1, FINAL: 2 };
export const stageRank = (stage: AiStage) => STAGE_ORDER[stage];

// Which stage the data of a visit has reached.
//   PHYSICAL = only the nurse's exam
//   LAB      = the lab finished
//   FINAL    = radiology finished, OR the lab finished and nobody asked for radiology
export function stageOf(admission: { labStatus: string; radiologyStatus: string }): AiStage {
  if (admission.radiologyStatus === "DONE") return "FINAL";
  if (admission.labStatus === "DONE") return admission.radiologyStatus === "NOT_REQUESTED" ? "FINAL" : "LAB";
  return "PHYSICAL";
}

function ageAt(dateOfBirth: Date, at: Date): number {
  let age = at.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthGap = at.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (monthGap < 0 || (monthGap === 0 && at.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

// Pain locations of the nurse screen -> the dataset's exam and history columns.
const LOCATION_COLUMNS: Record<string, { exam?: string; hpi?: string }> = {
  RUQ: { exam: "exam_tender_ruq", hpi: "hpi_ruq_pain" },
  RLQ: { exam: "exam_tender_rlq", hpi: "hpi_rlq_pain" },
  LUQ: { exam: "exam_tender_luq" },
  LLQ: { exam: "exam_tender_llq", hpi: "hpi_llq_pain" },
  EPIGASTRIC: { exam: "exam_tender_epigastric", hpi: "hpi_epigastric_pain" },
  SUPRAPUBIC: { exam: "exam_tender_suprapubic" },
  PERIUMBILICAL: {},
  DIFFUSE: {},
};

// Reads one visit from OUR database and turns it into a snapshot.
// Only the latest version of the nurse's record counts, voided lab values and draft or
// voided radiology reports are ignored (the same rules as the doctor's screen).
export async function loadAdmissionSnapshot(admissionId: string): Promise<PatientSnapshot | null> {
  const admission = await prisma.admission.findUnique({
    where: { id: admissionId },
    include: {
      patient: { select: { dateOfBirth: true, sex: true } },
      physicalRecords: { orderBy: { version: "desc" }, take: 1 },
      labReadings: {
        where: { voidedAt: null },
        orderBy: { enteredAt: "asc" },
        select: { id: true, test: true, value: true, enteredAt: true, enteredBy: { select: { fullName: true, staffCode: true } } },
      },
      radiologyReports: { where: { status: "SIGNED", voidedAt: null }, orderBy: { signedAt: "asc" } },
    },
  });
  const record = admission?.physicalRecords[0];
  if (!admission || !record) return null; // nothing to say before the nurse saved the exam

  const features: CaseFeatures = {};
  const put = (name: string, value: number | null | undefined) => {
    if (value !== null && value !== undefined && Number.isFinite(value)) features[name] = value;
  };

  // Labs: the FIRST value of each test, exactly like the dataset's <test>_first column.
  for (const view of buildResultViews(admission.labReadings)) put(LAB_CATALOG[view.test].dataset, view.first);

  // Vitals and body size.
  put("vs_temp_c", record.temperatureC);
  put("vs_hr", record.heartRate);
  put("vs_rr", record.respiratoryRate);
  put("vs_spo2", record.spo2);
  put("vs_sbp", record.systolic);
  put("vs_dbp", record.diastolic);
  put("vs_pain_score", record.painScore);
  if (record.temperatureC !== null) put("vs_fever", record.temperatureC >= 38 ? 1 : 0);
  put("omr_bmi", record.bmi);

  // The nurse ASKED about each symptom toggle, so "not ticked" means "no" (0), not "unknown".
  const symptoms = new Set<string>(record.symptoms);
  put("hpi_abdominal_pain", symptoms.has("ABDOMINAL_PAIN") || record.painLocation.length > 0 ? 1 : 0);
  put("hpi_nausea", symptoms.has("NAUSEA_VOMITING") ? 1 : 0);
  put("hpi_vomiting", symptoms.has("NAUSEA_VOMITING") ? 1 : 0);
  put("hpi_fever_chills", symptoms.has("FEVER") ? 1 : 0);
  put("hpi_diarrhea", symptoms.has("DIARRHEA") ? 1 : 0);
  put("hpi_constipation", symptoms.has("CONSTIPATION") ? 1 : 0);
  put("hpi_jaundice", symptoms.has("JAUNDICE") ? 1 : 0);
  put("hpi_hematemesis", record.redFlags.includes("HEMATEMESIS") ? 1 : 0);

  // Where it hurts: the marked places are 1. When at least one place is marked, the
  // others count as "no" (0).
  if (record.painLocation.length > 0) {
    put("exam_abd_tenderness", 1);
    for (const columns of Object.values(LOCATION_COLUMNS)) {
      if (columns.exam) put(columns.exam, 0);
      if (columns.hpi) put(columns.hpi, 0);
    }
    for (const location of record.painLocation) {
      const columns = LOCATION_COLUMNS[location];
      if (columns?.exam) put(columns.exam, 1);
      if (columns?.hpi) put(columns.hpi, 1);
    }
  }
  if (record.redFlags.includes("RIGID_ABDOMEN")) {
    put("exam_peritoneal_signs", 1);
    put("exam_guarding", 1);
  }
  if (record.redFlags.includes("SEVERE_DISTENSION")) put("exam_distension", 1);

  const notes: string[] = [];
  if (record.otherFindings) notes.push(`Nurse's other findings: ${record.otherFindings}`);
  if (record.onsetHoursAgo !== null) notes.push(`Pain started about ${record.onsetHoursAgo} hours before arrival.`);
  if (record.redFlags.length > 0) notes.push(`Red flags: ${record.redFlags.join(", ").toLowerCase().replaceAll("_", " ")}.`);

  return {
    stage: stageOf(admission),
    age: ageAt(admission.patient.dateOfBirth, admission.arrivedAt),
    sex: admission.patient.sex,
    features,
    complaint: record.chiefComplaint,
    notes,
    radiology: admission.radiologyReports
      .filter((report) => (report.findings ?? report.impression ?? "").trim().length > 0)
      .map((report) => ({
        exam: examLabel(report.exam),
        findings: report.findings ?? "",
        impression: report.impression,
        conclusion: report.conclusion,
      })),
  };
}

// ---------------------------------------------------------------- dataset patient (evaluation)

export function datasetSnapshot(row: {
  age: number | null;
  sex: Sex | null;
  features: unknown;
  radiologyText: string | null;
  radExamNames: string | null;
}, stage: AiStage = "FINAL"): PatientSnapshot {
  const features = (row.features ?? {}) as CaseFeatures;
  // At the PHYSICAL stage the AI may not see labs; at LAB it may not see radiology.
  const kept: CaseFeatures = {};
  for (const [name, value] of Object.entries(features)) {
    if (stage === "PHYSICAL" && LAB_FEATURES.includes(name)) continue;
    kept[name] = value;
  }
  const reports =
    stage === "FINAL" && row.radiologyText
      ? row.radiologyText.split(/\s\|\|\s/).map((findings, index) => ({
          exam: row.radExamNames?.split("|")[index]?.trim() || "Radiology report",
          findings,
          impression: null,
          conclusion: null,
        }))
      : [];
  return { stage, age: row.age, sex: row.sex, features: kept, complaint: null, notes: [], radiology: reports };
}

// ---------------------------------------------------------------- text for the prompt

const round = (value: number) => (Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10);

// Lab values as short readable lines, with "HIGH" / "LOW" against our normal ranges.
export function labLines(features: CaseFeatures): string[] {
  const lines: string[] = [];
  for (const name of LAB_FEATURES) {
    const value = features[name];
    const info = LAB_BY_DATASET.get(name);
    if (value === undefined || !info) continue;
    const flag =
      info.refHigh !== null && value > info.refHigh ? " HIGH" : info.refLow !== null && value < info.refLow ? " LOW" : "";
    lines.push(`${info.label} ${round(value)} ${info.unit}${flag}`);
  }
  return lines;
}

export function vitalsLine(features: CaseFeatures): string | null {
  const parts: string[] = [];
  const add = (name: string, text: (value: number) => string) => {
    const value = features[name];
    if (value !== undefined) parts.push(text(value));
  };
  add("vs_temp_c", (v) => `temperature ${round(v)} °C`);
  add("vs_hr", (v) => `heart rate ${round(v)}/min`);
  if (features.vs_sbp !== undefined) parts.push(`blood pressure ${round(features.vs_sbp)}/${features.vs_dbp !== undefined ? round(features.vs_dbp) : "?"} mmHg`);
  add("vs_rr", (v) => `respiratory rate ${round(v)}/min`);
  add("vs_spo2", (v) => `SpO2 ${round(v)}%`);
  add("vs_pain_score", (v) => `pain ${round(v)}/10`);
  add("omr_bmi", (v) => `BMI ${round(v)}`);
  return parts.length ? parts.join(", ") : null;
}

// Yes/no signs as two short lists: what is present, what was checked and absent.
export function flagLines(features: CaseFeatures): { present: string[]; absent: string[] } {
  const present: string[] = [];
  const absent: string[] = [];
  for (const name of [...SYMPTOM_FLAGS, ...EXAM_FLAGS]) {
    const value = features[name];
    if (value === undefined) continue;
    (value >= 1 ? present : absent).push(FLAG_LABELS[name] ?? name);
  }
  return { present, absent };
}

export const sexWord = (sex: Sex | null) => (sex === "MALE" ? "male" : sex === "FEMALE" ? "female" : "sex unknown");

// The full patient description the model reads.
export function describePatient(patient: PatientSnapshot, options: { maxReportChars?: number } = {}): string {
  const maxReport = options.maxReportChars ?? 2500;
  const lines: string[] = [];
  lines.push(`${patient.age ?? "unknown age"} years old, ${sexWord(patient.sex)}.`);
  if (patient.complaint) lines.push(`Chief complaint: ${patient.complaint}`);
  lines.push(...patient.notes);
  const vitals = vitalsLine(patient.features);
  if (vitals) lines.push(`Vitals: ${vitals}.`);
  const { present, absent } = flagLines(patient.features);
  if (present.length) lines.push(`Present: ${present.join(", ")}.`);
  if (absent.length) lines.push(`Checked and absent: ${absent.join(", ")}.`);
  const labs = labLines(patient.features);
  lines.push(labs.length ? `Labs: ${labs.join("; ")}.` : "Labs: none yet.");
  if (patient.radiology.length === 0) lines.push("Radiology: none yet.");
  for (const report of patient.radiology) {
    const text = report.findings.length > maxReport ? `${report.findings.slice(0, maxReport)} ...` : report.findings;
    lines.push(`Radiology (${report.exam}): ${text}`);
    if (report.impression) lines.push(`  Impression: ${report.impression}`);
    if (report.conclusion) lines.push(`  Radiologist's conclusion: ${report.conclusion.toLowerCase()}`);
  }
  return lines.join("\n");
}

export type { Disease };
