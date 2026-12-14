import type { NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
import { prisma } from "../config/database.js";
import { getSession } from "./session.js";
import type { AuthenticatedUser } from "./session.js";

export type Permission =
  | "VIEW_OVERSIGHT"
  | "RUN_VERIFICATION"
  | "PERSIST_SYNTHETIC_ALERTS"
  | "ASSIGN_ALERT"
  | "RESOLVE_ALERT"
  | "REVIEW_ALERT"
  | "MANAGE_USERS"
  | "VIEW_AUDIT_LOGS";

const permissions: Record<AuthenticatedUser["role"], Permission[]> = {
  ADMIN: [
    "VIEW_OVERSIGHT",
    "RUN_VERIFICATION",
    "PERSIST_SYNTHETIC_ALERTS",
    "ASSIGN_ALERT",
    "RESOLVE_ALERT",
    "REVIEW_ALERT",
    "MANAGE_USERS",
    "VIEW_AUDIT_LOGS",
  ],
  SENIOR_OFFICER: [
    "VIEW_OVERSIGHT",
    "RUN_VERIFICATION",
    "PERSIST_SYNTHETIC_ALERTS",
    "ASSIGN_ALERT",
    "RESOLVE_ALERT",
    "REVIEW_ALERT",
    "VIEW_AUDIT_LOGS",
  ],
  AUDITOR: [
    "VIEW_OVERSIGHT",
    "RUN_VERIFICATION",
    "PERSIST_SYNTHETIC_ALERTS",
    "REVIEW_ALERT",
    "VIEW_AUDIT_LOGS",
  ],
  REVIEWER: ["VIEW_OVERSIGHT", "RUN_VERIFICATION", "REVIEW_ALERT"],
  READ_ONLY: ["VIEW_OVERSIGHT"],
};

export function parseCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const pair of header.split(";")) {
    const [rawName, ...rest] = pair.trim().split("=");
    if (rawName === name) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
      sessionId?: string;
      csrfToken?: string;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const sessionId = parseCookie(req, "evitrace_session");
  const session = getSession(sessionId);
  if (!session) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, fullName: true, email: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) {
    if (sessionId) {
      const { destroySession } = await import("./session.js");
      destroySession(sessionId);
    }
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (user.role !== session.user.role) {
    if (sessionId) {
      const { destroySession } = await import("./session.js");
      destroySession(sessionId);
    }
    res.status(401).json({ error: "Authorization changed. Sign in again." });
    return;
  }
  req.authUser = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  };
  req.sessionId = sessionId ?? undefined;
  req.csrfToken = session.csrfToken;
  next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!permissions[req.authUser.role].includes(permission)) {
      res.status(403).json({ error: "You do not have permission for this action." });
      return;
    }
    next();
  };
}

export function requireMutationSafety(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173";
  if (origin && origin !== allowedOrigin) {
    res.status(403).json({ error: "Unexpected request origin." });
    return;
  }
  const sessionId = req.sessionId;
  const session = getSession(sessionId ?? null);
  const supplied = req.headers["x-csrf-token"];
  if (!session || typeof supplied !== "string" ||
      !cryptoTimingSafeEqual(supplied, session.csrfToken)) {
    res.status(403).json({ error: "Invalid CSRF token." });
    return;
  }
  next();
}

function cryptoTimingSafeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer);
}
