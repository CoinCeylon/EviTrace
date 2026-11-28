import { Router } from "express";
import {
  getAlert,
  getAlerts,
  getAlertsSummary,
  getAlertScanPreview,
  postAlertScan,
  postAlertReview,
} from "./alert.controller.js";
import { requireMutationSafety, requirePermission } from "../auth/auth.middleware.js";

const alertRouter = Router();

alertRouter.get("/summary", getAlertsSummary);
alertRouter.get("/scan-preview", getAlertScanPreview);
alertRouter.post("/scan", requirePermission("PERSIST_SYNTHETIC_ALERTS"), requireMutationSafety, postAlertScan);
alertRouter.get("/", getAlerts);
alertRouter.post("/:alertId/review", requirePermission("REVIEW_ALERT"), requireMutationSafety, postAlertReview);
alertRouter.get("/:alertId", getAlert);

export default alertRouter;
