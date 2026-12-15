import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validateBody } from "../../middleware/validateBody.js";
import * as doctorController from "./doctor.controller.js";
import { amendSchema, decisionSchema, requestRadiologySchema, takeSchema } from "./doctor.schemas.js";

export const doctorRouter = Router();

// Doctors only: the department isolation rule. This router is mounted at "/doctor"
// (not at the app root), so router.use() only guards /doctor/... paths.
doctorRouter.use(authenticate, requireRole("DOCTOR"));

// Look
doctorRouter.get("/catalog", doctorController.getCatalog);
doctorRouter.get("/queue", doctorController.getQueue);
doctorRouter.get("/admissions/:admissionId", doctorController.getCase);
doctorRouter.get("/patients/:patientId/history", doctorController.getPatientHistory);

// Act on a case
doctorRouter.post("/admissions/:admissionId/take", validateBody(takeSchema), doctorController.takeCase);
doctorRouter.post("/admissions/:admissionId/release", doctorController.releaseCase);
doctorRouter.post("/admissions/:admissionId/request-radiology", validateBody(requestRadiologySchema), doctorController.requestRadiology);
doctorRouter.post("/admissions/:admissionId/ai/rerun", doctorController.rerunAi);
doctorRouter.post("/admissions/:admissionId/decision", validateBody(decisionSchema), doctorController.decide);
doctorRouter.post("/decisions/:decisionId/amend", validateBody(amendSchema), doctorController.amend);