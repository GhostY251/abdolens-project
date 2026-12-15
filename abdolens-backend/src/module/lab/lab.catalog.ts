// The 26 lab tests of the dataset: name, unit, normal range and alarm limits.
// ONE table, so nothing about a test is written anywhere else.
//
// UNITS: conventional (MIMIC-IV style) units, so a value typed here lines up
//   with the numbers in the dataset when the RAG compares patients. If your CSV
//   uses another unit for a test, change that one line here and nothing else.
//
// LIMITS: working defaults for the demo, NOT clinical standards (same idea as
//   the nurse rules). Ask the course doctor to review THIS table once before
//   the final demo.
//     urgentHigh / urgentLow     -> the patient becomes URGENT
//     criticalHigh / criticalLow -> the patient becomes CRITICAL
//   "At or above" the high limits, "at or below" the low limits.
import type { LabTest } from "../../../generated/prisma/enums.js";

export type LabCategory =
  | "Liver enzymes"
  | "Liver function"
  | "Coagulation"
  | "Pancreatic enzymes"
  | "Blood count"
  | "Inflammation & sugar"
  | "Perfusion & cardiac"
  | "Kidney function"
  | "Electrolytes & minerals";

export type LabTestInfo = {
  dataset: string; // dataset column prefix: `${dataset}_first`, `${dataset}_min`, `${dataset}_max`
  label: string;
  category: LabCategory;
  unit: string;
  refLow: number | null; // normal range (shown on screen, never raises an alarm by itself)

  refHigh: number | null;
  urgentLow?: number;
  urgentHigh?: number;
  criticalLow?: number;
  criticalHigh?: number;
  hint?: string; // one short line shown inside an alert
};

// Key order = display order on screen (grouped by category, same as the dataset doc).
export const LAB_CATALOG: Record<LabTest, LabTestInfo> = {
  // --- Liver enzymes ---
  ALT: {
    dataset: "alt", label: "ALT", category: "Liver enzymes", unit: "U/L",
    refLow: 7, refHigh: 56, urgentHigh: 280,
    hint: "Liver cell injury (5x the upper limit or more).",
  },
  AST: {
    dataset: "ast", label: "AST", category: "Liver enzymes", unit: "U/L",
    refLow: 10, refHigh: 40, urgentHigh: 200,
    hint: "Liver cell injury (5x the upper limit or more).",
  },
  ALP: { dataset: "alp", label: "ALP", category: "Liver enzymes", unit: "U/L", refLow: 44, refHigh: 147 },
  GGT: { dataset: "ggt", label: "GGT", category: "Liver enzymes", unit: "U/L", refLow: 9, refHigh: 48 },

  // --- Liver function ---
  BILIRUBIN_TOTAL: {
    dataset: "bilirubin_total", label: "Total bilirubin", category: "Liver function", unit: "mg/dL",
    refLow: 0.1, refHigh: 1.2, urgentHigh: 3,
    hint: "Jaundice: think of a blocked bile duct (stone, cholangitis).",
  },
  BILIRUBIN_DIRECT: {
    dataset: "bilirubin_direct", label: "Direct bilirubin", category: "Liver function", unit: "mg/dL",

    refLow: 0, refHigh: 0.3, urgentHigh: 2,
    hint: "Bile is not draining: think of a blocked bile duct.",
  },
  ALBUMIN: { dataset: "albumin", label: "Albumin", category: "Liver function", unit: "g/dL", refLow: 3.5, refHigh: 5 },

  // --- Coagulation ---
  INR: {
    dataset: "inr", label: "INR", category: "Coagulation", unit: "ratio",
    refLow: 0.8, refHigh: 1.2, urgentHigh: 2, criticalHigh: 5,
    hint: "Blood clots too slowly: bleeding risk.",
  },
  PT: { dataset: "pt", label: "PT", category: "Coagulation", unit: "sec", refLow: 11, refHigh: 13.5 },
  PTT: {
    dataset: "ptt", label: "PTT", category: "Coagulation", unit: "sec",
    refLow: 25, refHigh: 35, urgentHigh: 70, criticalHigh: 100,
    hint: "Blood clots too slowly: bleeding risk.",
  },

  // --- Pancreatic enzymes ---
  LIPASE: {
    dataset: "lipase", label: "Lipase", category: "Pancreatic enzymes", unit: "U/L",
    refLow: 0, refHigh: 60, urgentHigh: 180, criticalHigh: 420,
    hint: "Pancreas: 3x the upper limit meets the lab criterion for acute pancreatitis.",
  },
  AMYLASE: {
    dataset: "amylase", label: "Amylase", category: "Pancreatic enzymes", unit: "U/L",
    refLow: 30, refHigh: 110, urgentHigh: 330,
    hint: "Pancreas: 3x the upper limit supports acute pancreatitis.",
  },

  // --- Blood count ---
  HEMOGLOBIN: {

    dataset: "hemoglobin", label: "Hemoglobin", category: "Blood count", unit: "g/dL",
    refLow: 12, refHigh: 17.5, urgentLow: 9, criticalLow: 7, criticalHigh: 20,
    hint: "Low: bleeding or severe anemia.",
  },
  PLATELETS: {
    dataset: "platelets", label: "Platelets", category: "Blood count", unit: "K/µL",
    refLow: 150, refHigh: 400, urgentLow: 50, criticalLow: 20, criticalHigh: 1000,
    hint: "Low: bleeding risk.",
  },
  WBC: {
    dataset: "wbc", label: "WBC", category: "Blood count", unit: "K/µL",
    refLow: 4, refHigh: 11, urgentLow: 3, urgentHigh: 15, criticalLow: 2, criticalHigh: 30,
    hint: "Infection or inflammation (high); weak defence (low).",
  },

  // --- Inflammation & sugar ---
  CRP: {
    dataset: "crp", label: "CRP", category: "Inflammation & sugar", unit: "mg/L",
    refLow: 0, refHigh: 10, urgentHigh: 100,
    hint: "Strong inflammation: a bacterial infection is likely.",
  },
  GLUCOSE: {
    dataset: "glucose", label: "Glucose", category: "Inflammation & sugar", unit: "mg/dL",
    refLow: 70, refHigh: 140, urgentLow: 54, urgentHigh: 300, criticalLow: 40, criticalHigh: 500,
    hint: "Dangerous blood sugar.",
  },

  // --- Perfusion & cardiac ---
  LACTATE: {
    dataset: "lactate", label: "Lactate", category: "Perfusion & cardiac", unit: "mmol/L",
    refLow: 0.5, refHigh: 2, urgentHigh: 2.5, criticalHigh: 4,
    hint: "Organs are not getting enough blood: look for sepsis or ischemia.",

  },
  TROPONIN_T: {
    dataset: "troponin_t", label: "Troponin T", category: "Perfusion & cardiac", unit: "ng/mL",
    refLow: 0, refHigh: 0.01, urgentHigh: 0.05, criticalHigh: 0.5,
    hint: "Heart muscle injury: upper-abdominal pain can be a heart attack.",
  },

  // --- Kidney function ---
  CREATININE: {
    dataset: "creatinine", label: "Creatinine", category: "Kidney function", unit: "mg/dL",
    refLow: 0.6, refHigh: 1.3, urgentHigh: 2, criticalHigh: 4,
    hint: "Kidney function is dropping.",
  },
  BUN: {
    dataset: "bun", label: "BUN", category: "Kidney function", unit: "mg/dL",
    refLow: 7, refHigh: 20, urgentHigh: 50, criticalHigh: 100,
    hint: "Dehydration, kidney failure or bleeding in the gut.",
  },

  // --- Electrolytes & minerals ---
  SODIUM: {
    dataset: "sodium", label: "Sodium", category: "Electrolytes & minerals", unit: "mEq/L",
    refLow: 135, refHigh: 145, urgentLow: 125, urgentHigh: 155, criticalLow: 120, criticalHigh: 160,
    hint: "Dangerous salt imbalance.",
  },
  POTASSIUM: {
    dataset: "potassium", label: "Potassium", category: "Electrolytes & minerals", unit: "mEq/L",
    refLow: 3.5, refHigh: 5, urgentLow: 3, urgentHigh: 6, criticalLow: 2.5, criticalHigh: 6.5,
    hint: "Dangerous for the heart rhythm.",
  },
  CALCIUM: {
    dataset: "calcium", label: "Calcium", category: "Electrolytes & minerals", unit: "mg/dL",

    refLow: 8.5, refHigh: 10.5, urgentLow: 7, urgentHigh: 12, criticalLow: 6, criticalHigh: 13,
    hint: "Low calcium is common in severe pancreatitis.",
  },
  MAGNESIUM: {
    dataset: "magnesium", label: "Magnesium", category: "Electrolytes & minerals", unit: "mg/dL",
    refLow: 1.7, refHigh: 2.2, urgentLow: 1.2, urgentHigh: 4, criticalLow: 1, criticalHigh: 5,
    hint: "Dangerous mineral imbalance.",
  },
  PHOSPHATE: {
    dataset: "phosphate", label: "Phosphate", category: "Electrolytes & minerals", unit: "mg/dL",
    refLow: 2.5, refHigh: 4.5, urgentLow: 1.5, criticalLow: 1,
    hint: "Dangerous mineral imbalance.",
  },
};

// Every test in display order, with its name attached (this is what GET /lab/catalog sends).
export const LAB_TEST_ORDER = Object.keys(LAB_CATALOG) as LabTest[];

export const LAB_CATALOG_LIST = LAB_TEST_ORDER.map((test) => ({ test, ...LAB_CATALOG[test] }));