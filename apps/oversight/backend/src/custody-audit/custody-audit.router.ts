import { Router } from "express";
import { getCustodyAudit } from "./custody-audit.controller.js";

const custodyAuditRouter = Router();

custodyAuditRouter.get("/:evidenceId", getCustodyAudit);

export default custodyAuditRouter;
