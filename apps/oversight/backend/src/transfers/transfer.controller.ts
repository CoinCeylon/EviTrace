import type { Request, Response } from "express";
import { z } from "zod";
import {
  getTransferDetail,
  getTransferList,
  getTransferSummary,
  type TransferListQuery,
} from "./transfer.service.js";

const transferIdSchema = z.string().trim().min(1).max(64).regex(/^[A-Z0-9-]+$/);

export const transferListQuerySchema = z.object({
  transferId: z.string().trim().min(1).max(64).optional(),
  evidenceId: z.string().trim().min(1).max(64).optional(),
  sendingInstitution: z.string().trim().min(1).max(64).optional(),
  receivingInstitution: z.string().trim().min(1).max(64).optional(),
  transferStatus: z.enum([
    "INITIATED",
    "SUBMITTED",
    "AWAITING_RECEIPT",
    "ACCEPTED",
    "REJECTED",
    "FAILED",
    "CANCELLED",
  ]).optional(),
  dateFrom: z.iso.datetime().optional(),
  dateTo: z.iso.datetime().optional(),
  acknowledgement: z.enum(["RECEIVED", "MISSING"]).optional(),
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

function localOnly(req: Request, res: Response): boolean {
  const address = req.ip;
  if (address !== "127.0.0.1" && address !== "::1" && address !== "::ffff:127.0.0.1") {
    res.status(403).json({ error: "This development transfer endpoint is local-only." });
    return false;
  }
  return true;
}

export async function getTransfers(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = transferListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid transfer query.",
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const query: TransferListQuery = {
    transferId: parsed.data.transferId,
    evidenceId: parsed.data.evidenceId,
    sendingInstitution: parsed.data.sendingInstitution,
    receivingInstitution: parsed.data.receivingInstitution,
    transferStatus: parsed.data.transferStatus,
    dateFrom: parsed.data.dateFrom ? new Date(parsed.data.dateFrom) : undefined,
    dateTo: parsed.data.dateTo ? new Date(parsed.data.dateTo) : undefined,
    acknowledgement: parsed.data.acknowledgement,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
  };
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await getTransferList(query));
  } catch (error: unknown) {
    console.error("Transfer list query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Transfer data is temporarily unavailable." });
  }
}

export async function getTransfersSummary(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await getTransferSummary());
  } catch (error: unknown) {
    console.error("Transfer summary query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Transfer summary is temporarily unavailable." });
  }
}

export async function getTransfer(req: Request, res: Response): Promise<void> {
  if (!localOnly(req, res)) return;
  const parsed = transferIdSchema.safeParse(req.params.transferId);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid transfer ID." });
    return;
  }
  try {
    const result = await getTransferDetail(parsed.data);
    if (!result) {
      res.status(404).json({ error: "Transfer not found." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("Transfer detail query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Transfer details are temporarily unavailable." });
  }
}
