// How a report looks on the way out. Used by the radiology screen and by the
// patient history (so the doctor sees exactly the same shape).
import type { Prisma } from "../../../generated/prisma/client.js";
import type { RadiologyConclusion, RadiologyExam, RadiologyReportStatus } from "../../../generated/prisma/enums.js";
import type { StaffName } from "../lab/lab.results.js";
import { RADIOLOGY_CATALOG } from "./radiology.catalog.js";

export const staffSelect = { fullName: true, staffCode: true } as const;

// Load a report with these relations, and toReportView() can describe it.
export const reportInclude = {
  createdBy: { select: staffSelect },
  signedBy: { select: staffSelect },
  addenda: { orderBy: { addedAt: "asc" }, include: { addedBy: { select: staffSelect } } },
} satisfies Prisma.RadiologyReportInclude;

export type ReportRow = {
  id: string;
  exam: RadiologyExam;
  status: RadiologyReportStatus;
  technique: string | null;
  findings: string | null;
  impression: string | null;
  conclusion: RadiologyConclusion | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: StaffName;
  signedAt: Date | null;
  signedBy: StaffName | null;
  addenda: { id: string; text: string; addedAt: Date; addedBy: StaffName }[];
};


// What a report still needs before it can be signed.
export function missingForSigning(report: {
  findings: string | null;
  impression: string | null;
  conclusion: RadiologyConclusion | null;
}): ("findings" | "impression" | "conclusion")[] {
  const missing: ("findings" | "impression" | "conclusion")[] = [];
  if (!report.findings) missing.push("findings");
  if (!report.impression) missing.push("impression");
  if (!report.conclusion) missing.push("conclusion");
  return missing;
}

export function toReportView(row: ReportRow) {
  const info = RADIOLOGY_CATALOG[row.exam];
  return {
    id: row.id,
    exam: row.exam,
    examLabel: info.label,
    status: row.status,
    technique: row.technique,
    findings: row.findings,
    impression: row.impression,
    conclusion: row.conclusion,
    // For a draft: which boxes are still empty (the screen can grey out "Sign report").
    missing: row.status === "DRAFT" ? missingForSigning(row) : [],
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    signedBy: row.signedBy,
    signedAt: row.signedAt,
    addenda: row.addenda.map((addendum) => ({

      id: addendum.id,
      text: addendum.text,
      addedBy: addendum.addedBy,
      addedAt: addendum.addedAt,
    })),
  };
}