import type { Request, Response } from "express";
import { z } from "zod";
import {
  getEvidenceDetail,
  getEvidenceTimeline,
  listEvidence,
  type EvidenceListQuery,
} from "./evidence.service.js";

export const evidenceIdSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

export const evidenceListQuerySchema = z.object({
  evidenceId: z.string().trim().min(1).max(64).optional(),
  caseId: z.string().trim().min(1).max(64).optional(),
  search: z.string().trim().min(1).max(128).optional(),
  evidenceType: z.string().trim().min(1).max(128).optional(),
  registeringInstitution: z.string().trim().min(1).max(64).optional(),
  currentCustodian: z.string().trim().min(1).max(64).optional(),
  workflowStatus: z.enum([
    "REGISTERED",
    "IN_TRANSIT",
    "AWAITING_RECEIPT",
    "RECEIVED",
    "UNDER_EXAMINATION",
    "EXAMINATION_COMPLETE",
    "REPORTED",
    "STATUS_UNKNOWN",
  ]).optional(),
  dateFrom: z.iso.datetime().optional(),
  dateTo: z.iso.datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).superRefine((value, ctx) => {
  if (value.dateFrom && value.dateTo && new Date(value.dateFrom) > new Date(value.dateTo)) {
    ctx.addIssue({
      code: "custom",
      message: "dateFrom must be earlier than or equal to dateTo",
      path: ["dateFrom"],
    });
  }
});

function isLoopbackAddress(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function localOnly(req: Request, res: Response): boolean {
  if (!isLoopbackAddress(req.ip)) {
    res.status(403).json({ error: "This development evidence endpoint is local-only." });
    return false;
  }
  return true;
}

export async function getEvidenceDirectory(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = evidenceListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid evidence query.",
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const query: EvidenceListQuery = {
    evidenceId: parsed.data.evidenceId,
    caseId: parsed.data.caseId,
    search: parsed.data.search,
    evidenceType: parsed.data.evidenceType,
    registeringInstitution: parsed.data.registeringInstitution,
    currentCustodian: parsed.data.currentCustodian,
    workflowStatus: parsed.data.workflowStatus,
    dateFrom: parsed.data.dateFrom ? new Date(parsed.data.dateFrom) : undefined,
    dateTo: parsed.data.dateTo ? new Date(parsed.data.dateTo) : undefined,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  };

  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await listEvidence(query));
  } catch (error: unknown) {
    console.error("Evidence list query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Evidence data is temporarily unavailable." });
  }
}

export async function getEvidenceProfile(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = evidenceIdSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  try {
    const result = await getEvidenceDetail(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Evidence profile query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Evidence profile is temporarily unavailable." });
  }
}

export async function getEvidenceTimelineHandler(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = evidenceIdSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  try {
    const result = await getEvidenceTimeline(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Evidence timeline query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Evidence timeline is temporarily unavailable." });
  }
}
