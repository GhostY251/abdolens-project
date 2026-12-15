import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validateBody } from "../../middleware/validateBody.js";
import * as labController from "./lab.controller.js";
import {
  baySchema,
  completeSchema,
  noteSchema,
  reasonSchema,
  saveResultsSchema,
} from "./lab.schemas.js";

export const labRouter = Router();

// Lab staff only — the department isolation rule. This router is mounted at
// "/lab" (not at the app root), so router.use() only guards /lab/... paths.
labRouter.use(authenticate, requireRole("LAB"));

// Look
labRouter.get("/catalog", labController.getCatalog);
labRouter.get("/queue", labController.getQueue);
labRouter.get("/bays", labController.getBays);
labRouter.get("/admissions/:admissionId", labController.getAdmission);

// Results
labRouter.post("/admissions/:admissionId/results", validateBody(saveResultsSchema), labController.saveResults);
labRouter.post("/admissions/:admissionId/complete", validateBody(completeSchema), labController.complete);
labRouter.post("/admissions/:admissionId/reopen", validateBody(reasonSchema), labController.reopen);
labRouter.post("/readings/:readingId/void", validateBody(reasonSchema), labController.voidReading);

// Decisions

labRouter.post("/admissions/:admissionId/downgrade", validateBody(noteSchema), labController.downgrade);
labRouter.post("/admissions/:admissionId/forward-radiology", validateBody(noteSchema), labController.forwardRadiology);

// Bay (bed)
labRouter.put("/admissions/:admissionId/bay", validateBody(baySchema), labController.setBay);