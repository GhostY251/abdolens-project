import { z } from "zod";

export const loginSchema = z.object({
  staffCode: z
    .string("Staff ID is required.")
    .trim()
    .min(1, "Staff ID is required.")
    .max(32, "Staff ID is too long.")
    .transform((value) => value.toUpperCase()),
  password: z
    .string("Password is required.")
    .min(1, "Password is required.")
    .max(72, "Password is too long."),
});

export type LoginInput = z.infer<typeof loginSchema>;