
import {
  Router,
  type Request,
  type Response,
} from "express";

import { z } from "zod";

import {
  getCardanoAuditor,
  serializeCardanoResult,
} from "./cardano-sdk.service.js";

import {
  requirePermission,
} from "../auth/auth.middleware.js";

const router = Router();

const assetSchema = z.string()
  .regex(/^[a-fA-F0-9]{56,120}$/)
  .refine((value) => value.length % 2 === 0)
  .transform((value) => value.toLowerCase());

function assetRoute(
  handler: (
    client: ReturnType<typeof getCardanoAuditor>,
    assetUnit: string
  ) => Promise<unknown>
) {
  return async (req: Request, res: Response) => {
    const parsed = assetSchema.safeParse(
      req.params.assetUnit
    );

    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid evidence NFT asset unit.",
      });
      return;
    }

    try {
      const result = await handler(
        getCardanoAuditor(),
        parsed.data
      );

      res.setHeader("Cache-Control", "no-store");
      res.json(serializeCardanoResult(result));

    } catch {
      res.status(503).json({
        status: "UNABLE_TO_VERIFY",
        error: "Cardano query unavailable.",
      });
    }
  };
}

router.get("/status", (_req, res) => {
  try {
    getCardanoAuditor();

    res.json({
      network: "preprod",
      sdk: "Cardano Oversight SDK",
      configured: true,
      readOnly: true,
    });

 } catch (error) {
  console.error("Cardano initialization failed:",
    error instanceof Error
      ? error.message.replace(/preprod[a-zA-Z0-9]+/g, "[REDACTED]")
      : "Unknown error"
  );

  res.status(503).json({
    configured: false,
    status: "UNABLE_TO_VERIFY",
  });
}
});

router.get(
  "/evidence/:assetUnit",
  assetRoute((client, asset) =>
    client.getEvidence(asset))
);

router.get(
  "/evidence/:assetUnit/custodian",
  assetRoute((client, asset) =>
    client.getCurrentCustodian(asset))
);

router.get(
  "/evidence/:assetUnit/transfer",
  assetRoute((client, asset) =>
    client.getPendingTransfer(asset))
);

router.get(
  "/evidence/:assetUnit/history",
  assetRoute((client, asset) =>
    client.getEvidenceHistory(asset))
);

router.get(
  "/evidence/:assetUnit/custody",
  assetRoute((client, asset) =>
    client.getCustodyHistory(asset))
);

router.get(
  "/evidence/:assetUnit/audit",
  requirePermission("RUN_VERIFICATION"),
  assetRoute((client, asset) =>
    client.auditEvidence(asset))
);

export default router;
