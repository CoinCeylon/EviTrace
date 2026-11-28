import type { Request, Response } from "express";
import { z } from "zod";
import { previewAlertScan } from "./detection.service.js";
import { getAlertDetail, getAlertSummary, listAlerts, persistScan } from "./alert.service.js";
import { requireMutationSafety, requirePermission } from "../auth/auth.middleware.js";
import { applyAlertReview, alertActionSchema } from "./review.service.js";

const enums = {
  category: z.enum(["MISSING_ACKNOWLEDGEMENT", "INVALID_SIGNATURE", "HASH_MISMATCH", "INVALID_EVENT_SEQUENCE", "BLOCKCHAIN_MISMATCH", "UNKNOWN_SIGNING_KEY"]),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  status: z.enum(["DETECTED", "ASSIGNED", "UNDER_REVIEW", "RESOLVED", "ESCALATED"]),
};

function loopback(req: Request): boolean {
  return req.ip === "127.0.0.1" || req.ip === "::1" || req.ip === "::ffff:127.0.0.1";
}

export async function getAlerts(req: Request, res: Response): Promise<void> {
  if (!loopback(req)) {
    res.status(403).json({ error: "This development alert endpoint is local-only." });
    return;
  }
  const schema = z.object({
    alertId: z.string().trim().min(1).max(64).optional(),
    evidenceId: z.string().trim().min(1).max(64).optional(),
    institutionId: z.string().trim().min(1).max(64).optional(),
    category: enums.category.optional(),
    severity: enums.severity.optional(),
    status: enums.status.optional(),
    search: z.string().trim().min(1).max(128).optional(),
    dateFrom: z.iso.datetime().optional(),
    dateTo: z.iso.datetime().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  }).superRefine((value, ctx) => {
    if (value.dateFrom && value.dateTo && new Date(value.dateFrom) > new Date(value.dateTo)) {
      ctx.addIssue({ code: "custom", message: "dateFrom must be earlier than or equal to dateTo", path: ["dateFrom"] });
    }
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert query.", details: parsed.error.flatten().fieldErrors });
    return;
  }
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await listAlerts({
      ...parsed.data,
      dateFrom: parsed.data.dateFrom ? new Date(parsed.data.dateFrom) : undefined,
      dateTo: parsed.data.dateTo ? new Date(parsed.data.dateTo) : undefined,
    }));
  } catch (error: unknown) {
    console.error("Alert list query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert data is temporarily unavailable." });
  }
}

export async function getAlertsSummary(req: Request, res: Response): Promise<void> {
  if (!loopback(req)) {
    res.status(403).json({ error: "This development alert endpoint is local-only." });
    return;
  }
  try {
    res.status(200).json(await getAlertSummary());
  } catch (error: unknown) {
    console.error("Alert summary query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert summary is temporarily unavailable." });
  }
}

export async function getAlert(req: Request, res: Response): Promise<void> {
  if (!loopback(req)) {
    res.status(403).json({ error: "This development alert endpoint is local-only." });
    return;
  }
  const id = z.string().trim().min(1).max(64).safeParse(req.params.alertId);
  if (!id.success) {
    res.status(400).json({ error: "Invalid alert ID." });
    return;
  }
  try {
    const result = await getAlertDetail(id.data);
    if (!result) {
      res.status(404).json({ error: "Alert not found." });
      return;
    }
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Alert detail query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert detail is temporarily unavailable." });
  }
}

export async function getAlertScanPreview(req: Request, res: Response): Promise<void> {
  if (!loopback(req)) {
    res.status(403).json({ error: "This development alert endpoint is local-only." });
    return;
  }
  const parsed = z.object({ evidenceId: z.string().trim().min(1).max(64).optional() }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid scan preview query." });
    return;
  }
  try {
    res.status(200).json(await previewAlertScan(parsed.data.evidenceId));
  } catch (error: unknown) {
    console.error("Alert scan preview failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert scan preview is temporarily unavailable." });
  }
}

export async function postAlertReview(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const alertId = z.string().trim().min(1).max(64).safeParse(req.params.alertId);
  if (!alertId.success) {
    res.status(400).json({ error: "Invalid alert ID." });
    return;
  }
  const parsed = alertActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert review action." });
    return;
  }
  try {
    const result = await applyAlertReview(
      alertId.data,
      parsed.data.action,
      parsed.data.notes,
      parsed.data.assignedReviewerId,
      req.authUser,
    );
    res.status(result.status).json(
      result.status === 200
        ? result
        : { error: "message" in result ? result.message : "Alert review failed." },
    );
  } catch (error: unknown) {
    console.error("Alert review failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert review is temporarily unavailable." });
  }
}

export async function postAlertScan(req: Request, res: Response): Promise<void> {
  if (!loopback(req)) {
    res.status(403).json({ error: "This development alert persistence endpoint is local-only." });
    return;
  }
  const origin = req.headers.origin;
  if (origin && origin !== "http://localhost:5173") {
    res.status(403).json({ error: "Unexpected mutation origin." });
    return;
  }
  if (process.env.ALERT_PERSISTENCE_ENABLED?.trim().toLowerCase() !== "true") {
    res.status(403).json({ error: "Alert persistence is disabled. It must be explicitly enabled in server configuration." });
    return;
  }
  const parsed = z.object({
    evidenceId: z.string().trim().min(1).max(64).optional(),
    confirmSyntheticPersistence: z.literal(true),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Explicit synthetic persistence confirmation is required." });
    return;
  }
  try {
    const preview = await previewAlertScan(parsed.data.evidenceId);
    if (preview.candidateAlerts.some((candidate) => !candidate.isDemo)) {
      res.status(403).json({ error: "Non-demo candidates cannot be persisted by this development endpoint." });
      return;
    }
    const result = await persistScan(parsed.data.evidenceId);
    res.status(200).json({
      ...result,
      evidenceItemsInspected: preview.evidenceItemsInspected,
      candidatesScanned: preview.candidateAlerts.length,
    });
  } catch (error: unknown) {
    console.error("Alert persistence failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Alert persistence is temporarily unavailable." });
  }
}
