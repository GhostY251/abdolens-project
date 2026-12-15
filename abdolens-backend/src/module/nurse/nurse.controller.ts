import type { Request, Response } from "express";

import * as nurseService from "./nurse.service.js";


export async function savePhysical(req: Request, res: Response) {
  // requireRole("NURSE") already ran, so req.staff is guaranteed to exist.
  const result = await nurseService.savePhysical(req.body, req.staff!.id);

  if (result.status === "possible_match") {
    // 409 Conflict: nothing was saved. The frontend shows the popup and,
    // if the nurse confirms, resends the exact same body plus
    // confirmedPatientId = result.candidate.id.
    res.status(409).json(result);
    return;
  }

  res.status(201).json(result);
}


