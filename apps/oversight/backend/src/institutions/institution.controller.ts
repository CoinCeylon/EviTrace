import type { Request, Response } from "express";
import { z } from "zod";
import {
  getInstitutionActivity,
  getInstitutionDetail,
  listInstitutions,
  type ActivityQuery,
} from "./institution.service.js";

const institutionIdSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

export const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  eventType: z.enum([
    "EVIDENCE_REGISTRATION",
    "TRANSFER_INITIATION",
    "RECEIPT_ACKNOWLEDGEMENT",
    "TRANSFER_REJECTION",
    "EXAMINATION_START",
    "EXAMINATION_COMPLETION",
    "REPORT_ISSUANCE",
  ]).optional(),
  dateFrom: z.iso.datetime().optional(),
  dateTo: z.iso.datetime().optional(),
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

function developmentLocalCheck(req: Request, res: Response): boolean {
  if (!isLoopbackAddress(req.ip)) {
    res.status(403).json({ error: "This development institution endpoint is local-only." });
    return false;
  }
  return true;
}

export async function getInstitutions(req: Request, res: Response): Promise<void> {
  if (!developmentLocalCheck(req, res)) return;
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      institutions: await listInstitutions(),
      limitations: {
        storedStatus:
          "Stored connectivity status is a database value, not a live institution health measurement.",
        liveApi:
          "Live institutional API monitoring is not implemented.",
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("Institution list query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Institution data is temporarily unavailable." });
  }
}

export async function getInstitution(req: Request, res: Response): Promise<void> {
  if (!developmentLocalCheck(req, res)) return;
  const parsedId = institutionIdSchema.safeParse(req.params.institutionId);
  if (!parsedId.success) {
    res.status(400).json({ error: "Invalid institution ID." });
    return;
  }
  try {
    const detail = await getInstitutionDetail(parsedId.data);
    if (!detail) {
      res.status(404).json({ error: "Institution not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(detail);
  } catch (error: unknown) {
    console.error("Institution detail query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Institution data is temporarily unavailable." });
  }
}

export async function getInstitutionActivityHandler(req: Request, res: Response): Promise<void> {
  if (!developmentLocalCheck(req, res)) return;
  const parsedId = institutionIdSchema.safeParse(req.params.institutionId);
  if (!parsedId.success) {
    res.status(400).json({ error: "Invalid institution ID." });
    return;
  }
  const parsedQuery = activityQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    res.status(400).json({
      error: "Invalid activity query.",
      details: parsedQuery.error.flatten().fieldErrors,
    });
    return;
  }

  const query: ActivityQuery = {
    page: parsedQuery.data.page,
    pageSize: parsedQuery.data.pageSize,
    eventType: parsedQuery.data.eventType,
    dateFrom: parsedQuery.data.dateFrom ? new Date(parsedQuery.data.dateFrom) : undefined,
    dateTo: parsedQuery.data.dateTo ? new Date(parsedQuery.data.dateTo) : undefined,
  };

  try {
    const response = await getInstitutionActivity(parsedId.data, query);
    if (!response) {
      res.status(404).json({ error: "Institution not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(response);
  } catch (error: unknown) {
    console.error("Institution activity query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Institution activity is temporarily unavailable." });
  }
}
