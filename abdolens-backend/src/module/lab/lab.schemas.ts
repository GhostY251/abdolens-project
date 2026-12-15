import { z } from "zod";
import { LabTest } from "../../../generated/prisma/enums.js";

// One typed value of one test. Numbers only (not text): an empty input box
// must never become a "0" reading. Units are fixed per test, see lab.catalog.ts.
const readingSchema = z.object({
  test: z.enum(LabTest),
  value: z.number().min(0).max(1_000_000),
});

// Each test at most once per save (a second value is a second save).
const readingsList = z
  .array(readingSchema)
  .max(26)
  .refine((list) => new Set(list.map((reading) => reading.test)).size === list.length, {
    message: "Send each test only once per save.",
  });

export type ReadingInput = z.infer<typeof readingSchema>;

// "Save progress": only the tests done so far, as many saves as needed.
export const saveResultsSchema = z.object({ results: readingsList.min(1) });

// "Save results (done)": may carry the last values too, so one click saves and finishes.
export const completeSchema = z.object({ results: readingsList.optional() }).default({});

const note = z.string().trim().max(300).optional();

// Downgrade / forward: the note is optional, and the whole body may be missing.
export const noteSchema = z.object({ note }).default({});

// Reopen / void: the reason is mandatory (it goes in the audit trail).

export const reasonSchema = z.object({
  reason: z.string().trim().min(3, "Give a short reason (at least 3 characters).").max(300),
});

// bayId = null empties the bay.
export const baySchema = z.object({ bayId: z.string().uuid().nullable() });

export const queueQuerySchema = z.object({
  status: z.enum(["all", "pending", "in_progress"]).default("all"),
});