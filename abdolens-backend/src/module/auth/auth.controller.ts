import type { Request, Response } from "express";
import { HttpError } from "../../lib/httpError.js";
import { DASHBOARD_BY_ROLE } from "./auth.constants.js";
import * as authService from "./auth.service.js";

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body);
  res.json(result);
}

export function me(req: Request, res: Response) {
  if (!req.staff) {
    throw new HttpError(401, "You are not signed in.");
  }
  res.json({
    staff: req.staff,
    dashboard: DASHBOARD_BY_ROLE[req.staff.role],
  });
}

export async function logout(req: Request, res: Response) {
  if (!req.tokenClaims) {
    throw new HttpError(401, "You are not signed in.");
  }
  await authService.logout(req.tokenClaims);
  res.status(204).send();
}