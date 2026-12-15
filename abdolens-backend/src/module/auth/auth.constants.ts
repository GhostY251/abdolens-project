import type { Role } from "../../../generated/prisma/enums.js";

// Where the frontend must send each person after login.
// The backend decides, the person never picks a role.
export const DASHBOARD_BY_ROLE: Record<Role, string> = {
  NURSE: "/nurse",
  LAB: "/lab",
  RADIOLOGY: "/radiology",
  DOCTOR: "/doctor",
};