import type { Request, Response } from "express";
import { z } from "zod";
import {
  getBlockchainStatus,
  listBlockchainTransactions,
  verifyEvidenceBlockchain,
  verifyBlockchainEventById,
} from "./blockchain.service.js";

const idSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

function localOnly(req: Request, res: Response): boolean {
  const address = req.ip;
  if (address !== "127.0.0.1" && address !== "::1" && address !== "::ffff:127.0.0.1") {
    res.status(403).json({ error: "This development blockchain endpoint is local-only." });
    return false;
  }
  return true;
}

export async function getBlockchainStatusHandler(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(await getBlockchainStatus());
}

export async function getEvidenceBlockchain(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = idSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  try {
    const result = await verifyEvidenceBlockchain(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Blockchain evidence verification failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Blockchain verification is temporarily unavailable." });
  }
}

export async function getEventBlockchain(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = idSchema.safeParse(req.params.eventId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid event ID." });
    return;
  }
  try {
    const result = await verifyBlockchainEventById(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Event not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Blockchain event verification failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Blockchain event verification is temporarily unavailable." });
  }
}

export async function getBlockchainTransactions(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const schema = z.object({
    evidenceId: z.string().trim().min(1).max(64).optional(),
    institutionId: z.string().trim().min(1).max(64).optional(),
    availability: z.enum(["PRESENT", "MISSING"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid transaction query.", details: parsed.error.flatten().fieldErrors });
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(await listBlockchainTransactions(parsed.data));
}
