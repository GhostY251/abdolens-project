import { randomUUID } from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { Prisma } from "../../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/httpError.js";
import { DUMMY_HASH, verifyPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { DASHBOARD_BY_ROLE } from "./auth.constants.js";
import type { LoginInput } from "./auth.schemas.js";

// Same message for "wrong ID", "wrong password" and "deactivated account",
// so nobody can find out which IDs exist.
const BAD_LOGIN = "Staff ID or password is incorrect.";

// Only ever sent AFTER the password was checked and was right, so it tells a
// stranger nothing about which accounts exist.
const ALREADY_SIGNED_IN = "This account is already signed in on another device. Sign out there first.";

export async function login({ staffCode, password }: LoginInput) {
  const staff = await prisma.staff.findUnique({ where: { staffCode } });

  // Always run the password check (even for unknown IDs) so timing is the same.
  const passwordOk = await verifyPassword(password, staff?.passwordHash ?? DUMMY_HASH);

  if (!staff || !staff.isActive || !passwordOk) {
    throw new HttpError(401, BAD_LOGIN);
  }

  // jti = a random ID for THIS session only. It is also saved on the staff row:
  // a token only works while its jti is the one saved there.
  const jti = randomUUID();


  const token = jwt.sign({ role: staff.role, jti }, env.JWT_SECRET, {
    subject: staff.id,
    algorithm: "HS256",
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
  const decoded = jwt.decode(token);
  if (!decoded || typeof decoded === "string" || !decoded.exp) {
    throw new HttpError(500, "Could not create the session.");
  }

  // One session per person. This ONE conditional update takes the slot only if
  // it is free, expired or abandoned, so two sign-ins at the same moment cannot
  // both win.
  const now = new Date();
  const slotIsFree: Prisma.StaffWhereInput[] = [
    { activeSessionJti: null }, // nobody is signed in
    { activeSessionExpiresAt: { lte: now } }, // the old token expired by itself
    { lastSeenAt: null }, // (safety net, should not happen)
  ];
  if (env.SESSION_ABANDONED_MINUTES > 0) {
    // silent for too long: the person probably closed the tab without signing out
    slotIsFree.push({ lastSeenAt: { lt: new Date(now.getTime() - env.SESSION_ABANDONED_MINUTES * 60_000) } });
  }
  const taken = await prisma.staff.updateMany({
    where: { id: staff.id, OR: slotIsFree },
    data: {
      activeSessionJti: jti,
      activeSessionExpiresAt: new Date(decoded.exp * 1000), // jwt "exp" is in seconds
      lastSeenAt: now,
      lastLoginAt: now,
    },
  });

  if (taken.count === 0) {
    throw new HttpError(409, ALREADY_SIGNED_IN, {
      code: "ALREADY_SIGNED_IN",
      // null = no takeover: the other device has to sign out (or the token must expire)
      takeoverAfterIdleMinutes: env.SESSION_ABANDONED_MINUTES > 0 ? env.SESSION_ABANDONED_MINUTES : null,
    });
  }

  return {
    token,
    staff: {
      id: staff.id,
      staffCode: staff.staffCode,
      fullName: staff.fullName,
      role: staff.role,
    },
    dashboard: DASHBOARD_BY_ROLE[staff.role],
  };
}

// Ends just THIS session. The account itself (isActive) is untouched —
// logout is session state, isActive is an admin decision about the account.
// It also frees the slot, so the person can sign in again right away.
export async function logout(claims: { jti: string; sub: string; exp: number }) {
  await prisma.revokedToken.upsert({
    where: { jti: claims.jti },
    update: {},
    create: {
      jti: claims.jti,
      staffId: claims.sub,
      expiresAt: new Date(claims.exp * 1000), // jwt "exp" is in seconds, Date wants ms
    },

  });
  // Only if the slot still belongs to THIS token (never free someone else's session).
  await prisma.staff.updateMany({
    where: { id: claims.sub, activeSessionJti: claims.jti },
    data: { activeSessionJti: null, activeSessionExpiresAt: null, lastSeenAt: null },
  });
}