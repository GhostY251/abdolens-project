// Postgres sorts UrgencyLevel in the order it's declared in schema.prisma
// (STANDARD, URGENT, CRITICAL), so this map gives every level a plain number
// to compare in JavaScript the same way.
import { UrgencyLevel } from "../../../generated/prisma/enums.js";

export const URGENCY_RANK: Record<UrgencyLevel, number> = {
  STANDARD: 0,
  URGENT: 1,
  CRITICAL: 2,
};

export function mostSevere(a: UrgencyLevel, b: UrgencyLevel): UrgencyLevel {
  return URGENCY_RANK[a] >= URGENCY_RANK[b] ? a : b;
}
