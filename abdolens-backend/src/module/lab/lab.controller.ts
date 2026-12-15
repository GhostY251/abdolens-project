import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/httpError.js";
import { LAB_CATALOG_LIST } from "./lab.catalog.js";
import { queueQuerySchema } from "./lab.schemas.js";
import * as labService from "./lab.service.js";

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

// requireRole("LAB") already ran, so req.staff is guaranteed to exist here.
const staffId = (req: Request) => req.staff!.id;

// The 26 tests with unit, normal range and group — the screen builds its inputs from this.
export function getCatalog(_req: Request, res: Response) {
  res.json({ tests: LAB_CATALOG_LIST });
}

export async function getQueue(req: Request, res: Response) {
  // req.query values can be string | string[] | ParsedQs at the type level.
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === "string") raw[key] = value;

  }
  const { status } = queueQuerySchema.parse(raw);
  res.json({ queue: await labService.getLabQueue(status) });
}

export async function getBays(_req: Request, res: Response) {
  res.json({ bays: await labService.listBays() });
}

export async function getAdmission(req: Request, res: Response) {
  res.json(await labService.getAdmissionDetail(idParam(req, "admissionId")));
}

export async function saveResults(req: Request, res: Response) {
  res.json(await labService.saveResults(idParam(req, "admissionId"), req.body.results, staffId(req)));
}

export async function complete(req: Request, res: Response) {
  res.json(await labService.completeLab(idParam(req, "admissionId"), req.body.results, staffId(req)));
}

export async function reopen(req: Request, res: Response) {
  res.json(await labService.reopenLab(idParam(req, "admissionId"), req.body.reason, staffId(req)));
}

export async function downgrade(req: Request, res: Response) {
  res.json(await labService.downgradeUrgency(idParam(req, "admissionId"), req.body.note, staffId(req)));
}

export async function forwardRadiology(req: Request, res: Response) {
  res.json(await labService.forwardToRadiology(idParam(req, "admissionId"), req.body.note, staffId(req)));
}


export async function setBay(req: Request, res: Response) {
  res.json(await labService.assignBay(idParam(req, "admissionId"), req.body.bayId, staffId(req)));
}

export async function voidReading(req: Request, res: Response) {
  res.json(await labService.voidReading(idParam(req, "readingId"), req.body.reason, staffId(req)));
}