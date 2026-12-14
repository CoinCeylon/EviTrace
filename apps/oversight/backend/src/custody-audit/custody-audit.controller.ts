import type { Request, Response } from "express";
import { z } from "zod";
import { runCustodyAudit } from "./custody-audit.service.js";

const evidenceIdSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

function isLoopbackAddress(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

export async function getCustodyAudit(req: Request, res: Response): Promise<void> {
  if (!isLoopbackAddress(req.ip)) {
    res.status(403).json({ error: "This development custody audit endpoint is local-only." });
    return;
  }

  const parsed = evidenceIdSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }

  try {
    const audit = await runCustodyAudit(parsed.data);
    if (!audit) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(audit);
  } catch (error: unknown) {
    console.error("Custody audit failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Custody audit is temporarily unavailable." });
  }
}
