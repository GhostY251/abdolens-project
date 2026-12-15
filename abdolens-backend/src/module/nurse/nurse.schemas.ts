import { z } from "zod";
import {
  AllergySeverity,
  ArrivalMode,
  PainLocation,
  RedFlag,
  Sex,
  Symptom,
  UrgencyLevel,
} from "../../../generated/prisma/enums.js";

const allergyInput = z.object({
  substance: z.string().trim().min(1),
  reaction: z.string().trim().optional(),
  severity: z.enum(AllergySeverity),
});

// What the nurse actually types on the Emergency Intake screen.
export const savePhysicalSchema = z.object({
  // --- Identity (used to find-or-create the Patient) ---
  fullName: z.string().trim().min(1, "Full name is required"),
  dateOfBirth: z.coerce.date(),
  sex: z.enum(Sex),
  nationalId: z.string().trim().min(1).optional(),
  arrivalMode: z.enum(ArrivalMode),

  // If a name+DOB "possible match" popup already fired once and the nurse
  // confirmed "yes, same person", the frontend resends the SAME request with
  // this set, so the save finishes in one call instead of a second round trip.
  confirmedPatientId: z.string().uuid().optional(),

  allergies: z.array(allergyInput).default([]),

  // --- Chief complaint ---
  chiefComplaint: z.string().trim().min(1, "Chief complaint is required"),
  onsetHoursAgo: z.number().nonnegative().optional(),
  symptoms: z.array(z.enum(Symptom)).default([]),
  painScore: z.number().int().min(0).max(10).optional(),
  painLocation: z.array(z.enum(PainLocation)).default([]),
  redFlags: z.array(z.enum(RedFlag)).default([]),
  otherFindings: z.string().trim().optional(),
  // The lab tests the doctor wants, typed by the nurse (the doctor is with her).
  // The lab screen shows this text. An empty box counts as "not filled".
  suggestedLabs: z
    .string()
    .trim()
    .max(500)
    .transform((value) => (value === "" ? undefined : value))
    .optional(),

  // --- Vitals ---
  heartRate: z.number().int().positive().optional(),
  systolic: z.number().int().positive().optional(),
  diastolic: z.number().int().positive().optional(),
  temperatureC: z.number().optional(),
  spo2: z.number().int().min(0).max(100).optional(),
  fio2Percent: z.number().int().min(21).max(100).default(21),
  respiratoryRate: z.number().int().positive().optional(),

  // --- Body measurements ---
  heightInches: z.number().positive().optional(),
  weightLbs: z.number().positive().optional(),

  // --- Nurse's own urgency call (optional: rules always run regardless) ---
  nurseUrgency: z.enum(UrgencyLevel).optional(),
  nurseNote: z.string().trim().optional(),
});

export type SavePhysicalInput = z.infer<typeof savePhysicalSchema>;

// findPatientQuerySchema moved to src/modules/patients/patients.schemas.ts
// — search isn't a nurse action, Lab/Radiology/Doctor use it.