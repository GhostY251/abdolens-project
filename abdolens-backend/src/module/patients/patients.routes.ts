import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import * as patientsController from "./patients.controller.js";

export const patientsRouter = Router();

// This router is mounted at app root ("/"), so router.use(...) would guard
// EVERY request the app receives, not just these 3 routes — that was a real
// bug (it swallowed the 404 handler too). Guard each route individually.
const guard = [authenticate, requireRole("LAB", "RADIOLOGY", "DOCTOR")];


const clinicalGuard = [authenticate, requireRole("LAB", "DOCTOR")];
const doctorGuard = [authenticate, requireRole("DOCTOR")];
// Lab, Radiology and Doctor need these — the nurse does not (she only
// fills values and saves; see nurse.routes.ts).
patientsRouter.get("/patients/search", ...guard, patientsController.searchPatients);
patientsRouter.get("/patients/:patientId/history", ...clinicalGuard, patientsController.getPatientHistory);
patientsRouter.get("/queue", ...doctorGuard, patientsController.getQueue);