import {z} from "zod";

export const findPatientQuerySchema = z.object({
  fullName: z.string().trim().min(1).optional(),
  dateOfBirth: z.coerce.date().optional(),
  mrn: z.string().trim().optional(),
  nationalId: z.string().trim().optional(),
});