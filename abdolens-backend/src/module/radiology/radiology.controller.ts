import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/httpError.js";
import { CONCLUSION_LIST, RADIOLOGY_CATALOG_LIST } from "./radiology.catalog.js";
import { getAdmissionDetail, getRadiologyQueue } from "./radiology.queries.js";
import { queueQuerySchema } from "./radiology.schemas.js";
import * as radiologyService from "./radiology.service.js";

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

// requireRole("RADIOLOGY") already ran, so req.staff is guaranteed to exist here.
const staffId = (req: Request) => req.staff!.id;

// The exam list and the 3 conclusions — the screen builds its dropdown and buttons from this.
export function getCatalog(_req: Request, res: Response) {
  res.json({ exams: RADIOLOGY_CATALOG_LIST, conclusions: CONCLUSION_LIST });
}

export async function getQueue(req: Request, res: Response) {
  // req.query values can be string | string[] | ParsedQs at the type level.
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {

    if (typeof value === "string") raw[key] = value;
  }
  const { status, urgency } = queueQuerySchema.parse(raw);
  res.json(await getRadiologyQueue(status, urgency));
}

export async function getAdmission(req: Request, res: Response) {
  res.json(await getAdmissionDetail(idParam(req, "admissionId")));
}

export async function createReport(req: Request, res: Response) {
  res.status(201).json(await radiologyService.createReport(idParam(req, "admissionId"), req.body, staffId(req)));
}

export async function updateReport(req: Request, res: Response) {
  res.json(await radiologyService.updateReport(idParam(req, "reportId"), req.body, staffId(req)));
}

export async function signReport(req: Request, res: Response) {
  res.json(await radiologyService.signReport(idParam(req, "reportId"), req.body, staffId(req)));
}

export async function addAddendum(req: Request, res: Response) {
  res.json(await radiologyService.addAddendum(idParam(req, "reportId"), req.body.text, staffId(req)));
}

export async function voidReport(req: Request, res: Response) {
  res.json(await radiologyService.voidReport(idParam(req, "reportId"), req.body.reason, staffId(req)));
}

export async function complete(req: Request, res: Response) {
  res.json(await radiologyService.completeRadiology(idParam(req, "admissionId"), req.body.note, staffId(req)));

}

export async function reopen(req: Request, res: Response) {
  res.json(await radiologyService.reopenRadiology(idParam(req, "admissionId"), req.body.reason, staffId(req)));
}

export async function downgrade(req: Request, res: Response) {
  res.json(await radiologyService.downgradeUrgency(idParam(req, "admissionId"), req.body.note, staffId(req)));
}

export async function cancelRequest(req: Request, res: Response) {
  res.json(await radiologyService.cancelRequest(idParam(req, "admissionId"), req.body.reason, staffId(req)));
}