import { z } from "zod";
import { CloseReason, Disease, RadiologyExam } from "../../../generated/prisma/enums.js";

// A text box: "" or only spaces means "nothing written" (stored as undefined).
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? undefined : value))
    .optional();

export const queueQuerySchema = z.object({
  urgency: z.enum(["all", "critical", "urgent", "standard"]).default("all"),
});

// takeOver = true only when the doctor presses "Take over" on a case another doctor holds.
export const takeSchema = z.object({ takeOver: z.boolean().default(false) });

export const requestRadiologySchema = z.object({
  note: text(500), // what should radiology look for?
  exam: z.enum(RadiologyExam).optional(), // the exam he suggests (optional)
});

const confirmPendingWork = z.boolean().default(false); // "Lab is still working. Close anyway?" -> true

// The three things a doctor can do to a visit.
//  APPROVE  = "I agree with the AI's top answer" (needs the AI answer he saw)
//  EDIT     = "I choose another diagnosis" (+ a short reason)
//  CLOSE_WITHOUT_DIAGNOSIS = patient left / transferred / entered by mistake
export const decisionSchema = z.discriminatedUnion("action", [
  z.object({

    action: z.literal("APPROVE"),
    aiDiagnosisId: z.string().uuid(),
    otherText: text(200),
    note: text(2000),
    confirmPendingWork,
  }),
  z
    .object({
      action: z.literal("EDIT"),
      finalDisease: z.enum(Disease),
      otherText: text(200),
      aiDiagnosisId: z.string().uuid().nullable().optional(),
      note: text(2000),
      confirmPendingWork,
    })
    .refine((body) => body.finalDisease !== "OTHER" || !!body.otherText, {
      path: ["otherText"],
      message: "Type the name of the diagnosis when you choose Other.",
    }),
  z
    .object({
      action: z.literal("CLOSE_WITHOUT_DIAGNOSIS"),
      reason: z.enum(CloseReason),
      note: text(2000),
      confirmPendingWork,
    })
    .refine((body) => body.reason !== "OTHER" || !!body.note, {
      path: ["note"],
      message: "Write the reason when you choose Other.",
    }),
]);
export type DecisionInput = z.infer<typeof decisionSchema>;


export const amendSchema = z
  .object({
    finalDisease: z.enum(Disease),
    otherText: text(200),
    reason: z.string().trim().min(3, "Write why the diagnosis changes.").max(2000),
  })
  .refine((body) => body.finalDisease !== "OTHER" || !!body.otherText, {
    path: ["otherText"],
    message: "Type the name of the diagnosis when you choose Other.",
  });
export type AmendInput = z.infer<typeof amendSchema>;