import type { Request, Response } from "express";
import { z } from "zod";
import {
  generateBlockchainReport,
  generateCustodyReport,
  generateEvidenceReport,
  generateExecutiveReport,
  generateIncidentReport,
  generateInstitutionReport,
} from "./report.service.js";

const idSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

function reportUser(req: Request) {
  if (!req.authUser) return null;
  return {
    id: req.authUser.id,
    fullName: req.authUser.fullName,
    role: req.authUser.role,
  };
}

function dateSchema() {
  return z.object({
    dateFrom: z.iso.datetime().optional(),
    dateTo: z.iso.datetime().optional(),
  }).superRefine((value, ctx) => {
    if (value.dateFrom && value.dateTo && new Date(value.dateFrom) > new Date(value.dateTo)) {
      ctx.addIssue({ code: "custom", message: "dateFrom must be earlier than or equal to dateTo", path: ["dateFrom"] });
    }
  });
}

export async function getReportTypes(req: Request, res: Response): Promise<void> {
  res.status(200).json({
    data: [
      { type: "EVIDENCE_INTEGRITY_AUDIT", subject: "evidence", requiredPermission: "VIEW_OVERSIGHT" },
      { type: "CHAIN_OF_CUSTODY", subject: "evidence", requiredPermission: "VIEW_OVERSIGHT" },
      { type: "INCIDENT_INVESTIGATION", subject: "alert", requiredPermission: "VIEW_OVERSIGHT" },
      { type: "INSTITUTION_COMPLIANCE", subject: "institution", requiredPermission: "VIEW_OVERSIGHT" },
      { type: "BLOCKCHAIN_VERIFICATION", subject: "evidence", requiredPermission: "RUN_VERIFICATION" },
      { type: "EXECUTIVE_OVERSIGHT_SUMMARY", subject: "none", requiredPermission: "VIEW_OVERSIGHT" },
    ],
  });
}

export async function getEvidenceReport(req: Request, res: Response): Promise<void> {
  const parsed = idSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const report = await generateEvidenceReport(parsed.data, user);
    if (!report) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.status(200).json(report);
  } catch (error: unknown) {
    console.error("Evidence report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Evidence report is temporarily unavailable." });
  }
}

export async function getCustodyReport(req: Request, res: Response): Promise<void> {
  const parsed = idSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const report = await generateCustodyReport(parsed.data, user);
    if (!report) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.status(200).json(report);
  } catch (error: unknown) {
    console.error("Custody report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Custody report is temporarily unavailable." });
  }
}

export async function getIncidentReport(req: Request, res: Response): Promise<void> {
  const parsed = idSchema.safeParse(req.params.alertId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert ID." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const report = await generateIncidentReport(parsed.data, user);
    if (!report) {
      res.status(404).json({ error: "Alert not found." });
      return;
    }
    res.status(200).json(report);
  } catch (error: unknown) {
    console.error("Incident report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Incident report is temporarily unavailable." });
  }
}

export async function getInstitutionReport(req: Request, res: Response): Promise<void> {
  const parsedId = idSchema.safeParse(req.params.institutionId);
  if (!parsedId.success) {
    res.status(400).json({ error: "Invalid institution ID." });
    return;
  }
  const parsedDates = dateSchema().safeParse(req.query);
  if (!parsedDates.success) {
    res.status(400).json({ error: "Invalid report date range." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const report = await generateInstitutionReport(
      parsedId.data,
      parsedDates.data.dateFrom,
      parsedDates.data.dateTo,
      user,
    );
    if (!report) {
      res.status(404).json({ error: "Institution not found." });
      return;
    }
    res.status(200).json(report);
  } catch (error: unknown) {
    console.error("Institution report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Institution report is temporarily unavailable." });
  }
}

export async function getBlockchainReport(req: Request, res: Response): Promise<void> {
  const parsed = idSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const report = await generateBlockchainReport(parsed.data, user);
    if (!report) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.status(200).json(report);
  } catch (error: unknown) {
    console.error("Blockchain report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Blockchain report is temporarily unavailable." });
  }
}

export async function getExecutiveReport(req: Request, res: Response): Promise<void> {
  const parsed = dateSchema().safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid report date range." });
    return;
  }
  const user = reportUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    res.status(200).json(await generateExecutiveReport(
      parsed.data.dateFrom,
      parsed.data.dateTo,
      user,
    ));
  } catch (error: unknown) {
    console.error("Executive report generation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Executive report is temporarily unavailable." });
  }
}
