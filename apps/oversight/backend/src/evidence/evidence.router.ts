import { Router } from "express";
import {
  getEvidenceDirectory,
  getEvidenceProfile,
  getEvidenceTimelineHandler,
} from "./evidence.controller.js";

const evidenceRouter = Router();

evidenceRouter.get("/", getEvidenceDirectory);
evidenceRouter.get("/:evidenceId/timeline", getEvidenceTimelineHandler);
evidenceRouter.get("/:evidenceId", getEvidenceProfile);

export default evidenceRouter;
