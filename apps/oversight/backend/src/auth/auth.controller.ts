import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { verifyPassword } from "./password.js";
import {
  createSession,
  destroySession,
  isAttemptBlocked,
  recordFailedAttempt,
} from "./session.js";
import { parseCookie } from "./auth.middleware.js";

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(1024),
});

function secureCookie(sessionId: string, secure: boolean): string {
  return [
    `evitrace_session=${encodeURIComponent(sessionId)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    secure ? "Secure" : "",
  ].filter(Boolean).join("; ");
}

export async function login(req: Request, res: Response): Promise<void> {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173";
  if (origin && origin !== allowedOrigin) {
    res.status(403).json({ error: "Unexpected request origin." });
    return;
  }
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }
  const { email, password } = parsed.data;
  if (isAttemptBlocked(email)) {
    res.status(429).json({ error: "Too many login attempts. Try again later." });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, fullName: true, email: true, role: true, isActive: true, passwordHash: true },
    });
    if (!user || !user.isActive ||
        !(await verifyPassword(password, user.passwordHash))) {
      recordFailedAttempt(email);
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const session = createSession({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    });
    res.setHeader("Set-Cookie", secureCookie(session.id, process.env.NODE_ENV === "production"));
    await prisma.oversightAuditLog.create({
      data: {
        userId: user.id,
        action: "LOGIN",
        target: "auth",
        outcome: "SUCCESS",
        details: { method: "password" },
      },
    });
    res.status(200).json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
      csrfToken: session.csrfToken,
    });
  } catch (error: unknown) {
    console.error("Login failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Authentication is temporarily unavailable." });
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  await prisma.oversightAuditLog.create({
    data: {
      userId: req.authUser.id,
      action: "LOGOUT",
      target: "auth",
      outcome: "SUCCESS",
    },
  });
  destroySession(req.sessionId ?? null);
  res.setHeader(
    "Set-Cookie",
    `evitrace_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
  );
  res.status(200).json({ success: true });
}

export function me(req: Request, res: Response): void {
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  res.status(200).json({
    user: req.authUser,
    csrfToken: req.csrfToken,
  });
}
