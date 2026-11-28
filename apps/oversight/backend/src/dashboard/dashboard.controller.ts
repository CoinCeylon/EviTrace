import type { Request, Response } from "express";
import { getDashboardData } from "./dashboard.service.js";

function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

export async function getDashboard(req: Request, res: Response): Promise<void> {
  if (!isLoopbackAddress(req.ip)) {
    res.status(403).json({
      error: "This development dashboard endpoint is local-only.",
    });
    return;
  }

  try {
    const dashboard = await getDashboardData();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(dashboard);
  } catch (error: unknown) {
    console.error("Dashboard query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({
      error: "Dashboard data is temporarily unavailable.",
    });
  }
}
