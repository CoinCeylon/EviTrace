import { Router } from "express";
import { requirePermission } from "../auth/auth.middleware.js";
import {
  getBlockchainReport,
  getCustodyReport,
  getEvidenceReport,
  getExecutiveReport,
  getIncidentReport,
  getInstitutionReport,
  getReportTypes,
} from "./report.controller.js";

const reportRouter = Router();

reportRouter.get("/types", getReportTypes);
reportRouter.get("/evidence/:evidenceId", requirePermission("VIEW_OVERSIGHT"), getEvidenceReport);
reportRouter.get("/custody/:evidenceId", requirePermission("VIEW_OVERSIGHT"), getCustodyReport);
reportRouter.get("/incidents/:alertId", requirePermission("VIEW_OVERSIGHT"), getIncidentReport);
reportRouter.get("/institutions/:institutionId", requirePermission("VIEW_OVERSIGHT"), getInstitutionReport);
reportRouter.get("/blockchain/:evidenceId", requirePermission("RUN_VERIFICATION"), getBlockchainReport);
reportRouter.get("/summary", requirePermission("VIEW_OVERSIGHT"), getExecutiveReport);

export default reportRouter;
