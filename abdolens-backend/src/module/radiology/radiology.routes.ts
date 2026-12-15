import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validateBody } from "../../middleware/validateBody.js";
import * as radiologyController from "./radiology.controller.js";
import {
  addendumSchema,
  createReportSchema,
  noteSchema,
  reasonSchema,
  signReportSchema,
  updateReportSchema,
} from "./radiology.schemas.js";

export const radiologyRouter = Router();

// Radiology staff only — the department isolation rule. This router is mounted at
// "/radiology" (not at the app root), so router.use() only guards /radiology/... paths.
radiologyRouter.use(authenticate, requireRole("RADIOLOGY"));

// Look
radiologyRouter.get("/catalog", radiologyController.getCatalog);
radiologyRouter.get("/queue", radiologyController.getQueue);
radiologyRouter.get("/admissions/:admissionId", radiologyController.getAdmission);


// Reports
radiologyRouter.post("/admissions/:admissionId/reports", validateBody(createReportSchema), radiologyController.createReport);
radiologyRouter.put("/reports/:reportId", validateBody(updateReportSchema), radiologyController.updateReport);
radiologyRouter.post("/reports/:reportId/sign", validateBody(signReportSchema), radiologyController.signReport);
radiologyRouter.post("/reports/:reportId/addendum", validateBody(addendumSchema), radiologyController.addAddendum);
radiologyRouter.post("/reports/:reportId/void", validateBody(reasonSchema), radiologyController.voidReport);


// Decisions
radiologyRouter.post("/admissions/:admissionId/complete", validateBody(noteSchema), radiologyController.complete);
radiologyRouter.post("/admissions/:admissionId/reopen", validateBody(reasonSchema), radiologyController.reopen);
radiologyRouter.post("/admissions/:admissionId/downgrade", validateBody(noteSchema), radiologyController.downgrade);
radiologyRouter.post("/admissions/:admissionId/cancel-request", validateBody(reasonSchema), radiologyController.cancelRequest);