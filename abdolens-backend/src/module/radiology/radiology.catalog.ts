// The imaging exams the radiologist can choose from, and the 3 possible
// conclusions. ONE file, so nothing about an exam is written anywhere else.
//
// The exams come from the yes/no exam columns of the dataset (cdm_final_modeling_table.csv),
// the ones that matter for an abdominal emergency plus the two chest exams that
// are often done with it. `dataset` is the exact column name in that file, kept
// here for the AI step later. There are no images in AbdoLens: the radiologist
// types the report (the model reads text only).
import type { RadiologyConclusion, RadiologyExam, UrgencyLevel } from "../../../generated/prisma/enums.js";

export type RadiologyExamInfo = {
  dataset: string;
  label: string;
  group: "Abdomen" | "Chest";
};

// Key order = display order on screen (most used first, as in the dataset).
export const RADIOLOGY_CATALOG: Record<RadiologyExam, RadiologyExamInfo> = {
  CT_ABDOMEN: { dataset: "CT_Abdomen", label: "CT abdomen / pelvis", group: "Abdomen" },
  ULTRASOUND_ABDOMEN: { dataset: "Ultrasound_Abdomen", label: "Ultrasound abdomen", group: "Abdomen" },
  XRAY_ABDOMEN: { dataset: "Radiograph_Abdomen", label: "X-ray abdomen", group: "Abdomen" },
  MRCP: { dataset: "MRCP_Abdomen", label: "MRCP (bile ducts)", group: "Abdomen" },
  MRI_ABDOMEN: { dataset: "MRI_Abdomen", label: "MRI abdomen", group: "Abdomen" },
  ERCP: { dataset: "ERCP_Abdomen", label: "ERCP", group: "Abdomen" },
  CT_ENTEROGRAPHY: { dataset: "CTU_Abdomen", label: "CT enterography", group: "Abdomen" },
  MR_ENTEROGRAPHY: { dataset: "MRE_Abdomen", label: "MR enterography", group: "Abdomen" },
  UPPER_GI_SERIES: { dataset: "Upper GI Series_Abdomen", label: "Upper GI series", group: "Abdomen" },
  XRAY_CHEST: { dataset: "Radiograph_Chest", label: "X-ray chest", group: "Chest" },
  CT_CHEST: { dataset: "CT_Chest", label: "CT chest", group: "Chest" },
};

export const RADIOLOGY_EXAM_ORDER = Object.keys(RADIOLOGY_CATALOG) as RadiologyExam[];


export const RADIOLOGY_CATALOG_LIST = RADIOLOGY_EXAM_ORDER.map((exam) => ({ exam, ...RADIOLOGY_CATALOG[exam] }));

export const examLabel = (exam: RadiologyExam) => RADIOLOGY_CATALOG[exam].label;

// The conclusion decides the urgency. NORMAL means "no ACUTE abnormality":
// old or incidental findings are written in the text and stay NORMAL.
export type ConclusionInfo = {
  value: RadiologyConclusion;
  label: string;
  hint: string;
  urgency: UrgencyLevel; // the urgency this conclusion asks for
};

export const CONCLUSION_CATALOG: Record<RadiologyConclusion, ConclusionInfo> = {
  NORMAL: {
    value: "NORMAL",
    label: "Normal",
    hint: "No acute abnormality. Old or incidental findings go in the text.",
    urgency: "STANDARD",
  },
  ABNORMAL: {
    value: "ABNORMAL",
    label: "Abnormal",
    hint: "An acute finding that needs attention. Urgency becomes at least Urgent.",
    urgency: "URGENT",
  },
  CRITICAL: {
    value: "CRITICAL",
    label: "Critical",
    hint: "A life-threatening finding. Urgency becomes Critical.",
    urgency: "CRITICAL",

  },
};

export const CONCLUSION_LIST = Object.values(CONCLUSION_CATALOG);