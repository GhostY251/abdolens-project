// The radiology "alarm". Looks at the SIGNED reports of a visit and says how
// urgent the radiologist's conclusions are. Pure functions: no database, no Express.
//
// Rule of thumb (same as the lab): the worst signed conclusion counts. A report
// written in error is fixed by VOIDING it, and voiding never lowers the urgency
// by itself. Only the signed "Downgrade to Standard" can do that.
import type { RadiologyConclusion, RadiologyExam, UrgencyLevel } from "../../../generated/prisma/enums.js";
import { URGENCY_RANK } from "../nurse/nurse.constants.js";
import { CONCLUSION_CATALOG, examLabel } from "./radiology.catalog.js";

// What the rules need to know about one report.
export type SignedReport = {
  id: string;
  exam: RadiologyExam;
  conclusion: RadiologyConclusion;
  impression: string | null;
};

export type RadiologyFinding = {
  reportId: string;
  exam: RadiologyExam;
  examLabel: string;
  conclusion: RadiologyConclusion;
  level: UrgencyLevel; // URGENT or CRITICAL
  impression: string | null;
};

export type RadiologyEvaluation = { level: UrgencyLevel; findings: RadiologyFinding[] };

export type RadiologyAlert = {
  // CRITICAL_FINDING / ACUTE_FINDING: a signed report is alarming.
  // NO_ACUTE_FINDING: every signed report is normal but the patient is still

  //   URGENT / CRITICAL -> the radiologist may press "Downgrade to Standard".
  kind: "CRITICAL_FINDING" | "ACUTE_FINDING" | "NO_ACUTE_FINDING";
  level: UrgencyLevel; // what the REPORTS say (STANDARD for NO_ACUTE_FINDING)
  title: string;
  message: string;
  findings: RadiologyFinding[];
};

export function evaluateRadiology(reports: SignedReport[]): RadiologyEvaluation {
  const findings: RadiologyFinding[] = [];
  for (const report of reports) {
    const level = CONCLUSION_CATALOG[report.conclusion].urgency;
    if (level === "STANDARD") continue;
    findings.push({
      reportId: report.id,
      exam: report.exam,
      examLabel: examLabel(report.exam),
      conclusion: report.conclusion,
      level,
      impression: report.impression,
    });
  }
  // Most severe first (stable sort: the order of the reports is kept inside a level).
  findings.sort((a, b) => URGENCY_RANK[b.level] - URGENCY_RANK[a.level]);
  return { level: findings.length === 0 ? "STANDARD" : findings[0]!.level, findings };
}

// The card on the radiology screen. null = nothing to say.
export function buildRadiologyAlert(
  evaluation: RadiologyEvaluation,
  admissionUrgency: UrgencyLevel,
  signedReports: number,

): RadiologyAlert | null {
  if (signedReports === 0) return null; // nothing signed yet, nothing to judge

  if (evaluation.level === "CRITICAL") {
    return {
      kind: "CRITICAL_FINDING",
      level: "CRITICAL",
      title: "CRITICAL RADIOLOGY FINDING",
      message: "A signed report has a Critical conclusion. The patient is now Critical and the doctor sees it first.",
      findings: evaluation.findings,
    };
  }

  if (evaluation.level === "URGENT") {
    return {
      kind: "ACUTE_FINDING",
      level: "URGENT",
      title: "ACUTE RADIOLOGY FINDING",
      message: "A signed report has an Abnormal (acute) conclusion. The patient is at least Urgent.",
      findings: evaluation.findings,
    };
  }

  if (URGENCY_RANK[admissionUrgency] >= URGENCY_RANK.URGENT) {
    return {
      kind: "NO_ACUTE_FINDING",
      level: "STANDARD",
      title: "RADIOLOGY SHOWS NO ACUTE FINDING",
      message: `The patient is ${admissionUrgency}, but every signed report is Normal. You can downgrade to Standard if the whole picture agrees.`,
      findings: [],
    };
  }


  return null;
}