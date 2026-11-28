import type { Request, Response } from "express";
import { z } from "zod";
import { listInstitutionKeys, verifyEvidence, verifyEvent } from "./signature.service.js";

const idSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

function localOnly(req: Request, res: Response): boolean {
  const address = req.ip;
  if (address !== "127.0.0.1" && address !== "::1" && address !== "::ffff:127.0.0.1") {
    res.status(403).json({ error: "This development signature endpoint is local-only." });
    return false;
  }
  return true;
}

export async function getSignatureKeys(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const querySchema = z.object({
    institutionId: z.string().trim().min(1).max(64).optional(),
    algorithm: z.enum(["ED25519", "HMAC_SHA256", "UNSPECIFIED"]).optional(),
    status: z.enum(["ACTIVE", "EXPIRED", "REVOKED", "SUPERSEDED"]).optional(),
  });
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid key filter.", details: parsed.error.flatten().fieldErrors });
    return;
  }
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await listInstitutionKeys(parsed.data));
  } catch (error: unknown) {
    console.error("Key registry query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Public-key registry is temporarily unavailable." });
  }
}

export async function getEvidenceSignatures(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = idSchema.safeParse(req.params.evidenceId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid evidence ID." });
    return;
  }
  try {
    const result = await verifyEvidence(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Evidence not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Evidence signature verification failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Signature verification is temporarily unavailable." });
  }
}

export async function getEventSignature(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = idSchema.safeParse(req.params.eventId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid event ID." });
    return;
  }
  try {
    const result = await verifyEvent(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Event not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Event signature verification failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Event signature verification is temporarily unavailable." });
  }
}
