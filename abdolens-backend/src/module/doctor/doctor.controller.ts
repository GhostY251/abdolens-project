import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/httpError.js";
import { CLOSE_REASON_LIST, DISEASE_LIST } from "./doctor.catalog.js";
import { getDoctorCase, getDoctorPatientHistory, getDoctorQueue } from "./doctor.queries.js";
import { queueQuerySchema } from "./doctor.schemas.js";
import * as doctorService from "./doctor.service.js";

const idSchema = z.string().uuid();

// Express 5 types route params as string | string[]: normalise, and refuse a
// malformed id with a clean 400 instead of searching the database for it.
function idParam(req: Request, name: string): string {
  const parsed = idSchema.safeParse(String(req.params[name] ?? ""));
  if (!parsed.success) {
    throw new HttpError(400, `${name} must be a valid id.`);
  }
  return parsed.data;
}

// requireRole("DOCTOR") already ran, so req.staff is guaranteed to exist here.
const doctorId = (req: Request) => req.staff!.id;

// The dropdown of final diagnoses and the reasons for "Close without diagnosis".
export function getCatalog(_req: Request, res: Response) {
  res.json({ diseases: DISEASE_LIST, closeReasons: CLOSE_REASON_LIST });
}

export async function getQueue(req: Request, res: Response) {
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === "string") raw[key] = value;

  }
  const { urgency } = queueQuerySchema.parse(raw);
  res.json(await getDoctorQueue(doctorId(req), urgency));
}

export async function getCase(req: Request, res: Response) {
  res.json(await getDoctorCase(idParam(req, "admissionId"), doctorId(req)));
}

export async function takeCase(req: Request, res: Response) {
  res.json(await doctorService.takeCase(idParam(req, "admissionId"), req.body.takeOver, doctorId(req)));
}

export async function releaseCase(req: Request, res: Response) {
  res.json(await doctorService.releaseCase(idParam(req, "admissionId"), doctorId(req)));
}

export async function requestRadiology(req: Request, res: Response) {
  res.json(await doctorService.requestRadiology(idParam(req, "admissionId"), req.body, doctorId(req)));
}

export async function decide(req: Request, res: Response) {
  res.status(201).json(await doctorService.decide(idParam(req, "admissionId"), req.body, doctorId(req)));
}

export async function amend(req: Request, res: Response) {
  res.status(201).json(await doctorService.amendDecision(idParam(req, "decisionId"), req.body, doctorId(req)));
}

export async function getPatientHistory(req: Request, res: Response) {
  res.json(await getDoctorPatientHistory(idParam(req, "patientId")));
}
// "Run AI again": queues a new AI run (the worker answers in the background).
export async function rerunAi(req: Request, res: Response) {
  res.status(202).json(await doctorService.rerunAi(idParam(req, "admissionId"), doctorId(req)));
}
