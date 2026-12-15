// Small helpers for the smoke tests (development only).
// Since one person can only be signed in on ONE device at a time, every test run
// starts by signing everybody out, otherwise the second run would get a 409.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

// Signs everybody out (frees every session slot).
export async function resetSessions() {
  await prisma.staff.updateMany({
    data: { activeSessionJti: null, activeSessionExpiresAt: null, lastSeenAt: null },
  });
}

// Pretend this person's open session has not made a request for `minutes` minutes.
export async function ageSession(staffCode: string, minutes: number) {
  await prisma.staff.update({
    where: { staffCode },
    data: { lastSeenAt: new Date(Date.now() - minutes * 60_000) },
  });
}

// Pretend this person's token has expired by itself.
export async function expireSession(staffCode: string) {
  await prisma.staff.update({
    where: { staffCode },
    data: { activeSessionExpiresAt: new Date(Date.now() - 1000) },
  });
}