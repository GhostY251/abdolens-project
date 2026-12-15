import type { Request, Response } from "express";
import { HttpError } from "../../lib/httpError.js";
import * as patientsService from "./patients.service.js";
import { findPatientQuerySchema } from "./patients.schemas.js";

export async function searchPatients(req: Request, res: Response) {
  // req.query values can be string | string[] | ParsedQs at the type level;
  // the schema only accepts plain strings, so normalize first.
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === "string") raw[key] = value;
  }
  const query = findPatientQuerySchema.parse(raw);
  const results = await patientsService.searchPatients(query);
  res.json({ results });
}

export async function getPatientHistory(req: Request, res: Response) {
  const patientId = String(req.params.patientId ?? "");
  if (!patientId) {
    throw new HttpError(400, "patientId is required.");
  }
  const history = await patientsService.getPatientHistory(patientId);
  res.json(history);
}

export async function getQueue(_req: Request, res: Response) {
  const queue = await patientsService.getQueue();
  res.json({ queue });
}