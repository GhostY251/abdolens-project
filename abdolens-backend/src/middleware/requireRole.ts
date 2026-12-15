import type { RequestHandler } from "express";
import type { Role } from "../../generated/prisma/enums.js";
import { HttpError } from "../lib/httpError.js";

// Use AFTER authenticate. Example:
//   router.get("/lab/queue", authenticate, requireRole("LAB"), handler)
export function requireRole(...allowed: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.staff) {
      throw new HttpError(401, "You are not signed in.");
    }
    if (!allowed.includes(req.staff.role)) {
      throw new HttpError(403, "You do not have access to this part of the system.");
    }
    next();
  };
}
