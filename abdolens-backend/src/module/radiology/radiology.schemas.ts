import { z } from "zod";
import { RadiologyConclusion, RadiologyExam } from "../../../generated/prisma/enums.js";

// A text box: "" means "empty the box" (stored as null), not sent means "leave it as it is".
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .optional();

const technique = text(2000); // protocol / probe
const findings = text(20000); // the full report text
const impression = text(3000); // the short summary
const conclusion = z.enum(RadiologyConclusion).nullable().optional();
const finish = z.boolean().default(false); // sign AND mark radiology done in one click

export type ReportFields = Partial<{
  exam: RadiologyExam;
  technique: string | null;
  findings: string | null;
  impression: string | null;
  conclusion: RadiologyConclusion | null;
}>;

// "Save draft" (a new exam). Only the exam type is required: a draft may be incomplete.
// sign = true signs it at once (then findings, impression and conclusion are required);
// finish = true also marks radiology done.
export const createReportSchema = z.object({
  exam: z.enum(RadiologyExam),
  technique,

  findings,
  impression,
  conclusion,
  sign: z.boolean().default(false),
  finish,
});
export type CreateReportInput = z.infer<typeof createReportSchema>;

// "Save draft" again on an existing draft: send only what changed.
export const updateReportSchema = z
  .object({
    exam: z.enum(RadiologyExam).optional(),
    technique,
    findings,
    impression,
    conclusion,
    sign: z.boolean().default(false),
    finish,
  })
  .refine(
    (body) =>
      body.sign ||
      body.finish ||
      [body.exam, body.technique, body.findings, body.impression, body.conclusion].some((value) => value !== undefined),
    { message: "Send at least one field to change." },
  );
export type UpdateReportInput = z.infer<typeof updateReportSchema>;

// "Sign report": may carry the last edits too, so one click saves and signs.
export const signReportSchema = z
  .object({
    exam: z.enum(RadiologyExam).optional(),

    technique,
    findings,
    impression,
    conclusion,
    finish,
  })
  .prefault({});
export type SignReportInput = z.infer<typeof signReportSchema>;

export const addendumSchema = z.object({
  text: z.string().trim().min(3, "Write the addendum (at least 3 characters).").max(5000),
});

// Complete / downgrade: the note is optional, and the whole body may be missing.
export const noteSchema = z.object({ note: z.string().trim().max(300).optional() }).default({});

// Void / reopen / cancel request: the reason is mandatory (it goes in the audit trail).
export const reasonSchema = z.object({
  reason: z.string().trim().min(3, "Give a short reason (at least 3 characters).").max(300),
});

export const queueQuerySchema = z.object({
  status: z.enum(["all", "pending", "in_progress"]).default("all"),
  urgency: z.enum(["all", "critical", "urgent", "standard"]).default("all"),
});