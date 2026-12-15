import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validateBody } from "../../middleware/validateBody.js";
import * as nurseController from "./nurse.controller.js";
import { savePhysicalSchema } from "./nurse.schemas.js";

export const nurseRouter = Router();

// Every route here is nurse-only — the department isolation rule.
nurseRouter.use(authenticate, requireRole("NURSE"));

nurseRouter.post("/patients", validateBody(savePhysicalSchema), nurseController.savePhysical);
nurseRouter.post("/patients", validateBody(savePhysicalSchema), nurseController.savePhysical);
