import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { HttpError } from "../lib/httpError.js";
import { prisma } from "../lib/prisma.js";

// "Last seen" is refreshed at most this often (one small write, not one per request).
const LAST_SEEN_EVERY_MS = 30_000;

// Put this before any route that needs a signed-in person.
// It reads "Authorization: Bearer <token>", checks it, loads the staff member
// from the database (so a deactivated account stops working at once) and
// stores them in req.staff.
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw new HttpError(401, "You are not signed in.");
  }

  const token = header.slice("Bearer ".length).trim();

  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new HttpError(401, "Your session is invalid or has expired. Please sign in again.");
  }

  if (typeof payload === "string" || !payload.sub || !payload.jti || !payload.exp) {
    throw new HttpError(401, "Your session is invalid. Please sign in again.");
  }


  // Was THIS exact token logged out already?
  const revoked = await prisma.revokedToken.findUnique({ where: { jti: payload.jti } });
  if (revoked) {
    throw new HttpError(401, "You have been signed out. Please sign in again.");
  }

  const staff = await prisma.staff.findUnique({ where: { id: payload.sub } });
  if (!staff || !staff.isActive) {
    throw new HttpError(401, "This account is not active.");
  }

  // One session per person: this token must be the CURRENT session. A token that
  // was replaced (an abandoned session taken over) or never claimed the slot is refused.
  if (staff.activeSessionJti !== payload.jti) {
    throw new HttpError(401, "You have been signed out. Please sign in again.");
  }

  // Being used keeps the session from counting as abandoned.
  const now = Date.now();
  if (!staff.lastSeenAt || now - staff.lastSeenAt.getTime() > LAST_SEEN_EVERY_MS) {
    await prisma.staff.updateMany({
      where: { id: staff.id, activeSessionJti: payload.jti },
      data: { lastSeenAt: new Date(now) },
    });
  }

  req.staff = {
    id: staff.id,
    staffCode: staff.staffCode,
    fullName: staff.fullName,
    role: staff.role,
  };

  req.tokenClaims = { jti: payload.jti, sub: payload.sub, exp: payload.exp };

  next();
}