import type { Request, Response } from "express";
import { z } from "zod";
import { createUser, getUser, listUsers, updateUser } from "./user.service.js";
import { requireMutationSafety } from "../auth/auth.middleware.js";

export async function getUsers(req: Request, res: Response): Promise<void> {
  const schema = z.object({
    search: z.string().trim().min(1).max(128).optional(),
    role: z.enum(["ADMIN", "SENIOR_OFFICER", "AUDITOR", "REVIEWER", "READ_ONLY"]).optional(),
    active: z.enum(["true", "false"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user query." });
    return;
  }
  try {
    res.status(200).json(await listUsers({
      search: parsed.data.search,
      role: parsed.data.role,
      active: parsed.data.active === undefined ? undefined : parsed.data.active === "true",
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    }));
  } catch (error: unknown) {
    console.error("User list failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "User directory is temporarily unavailable." });
  }
}

export async function getUserDetail(req: Request, res: Response): Promise<void> {
  try {
    const result = await getUser(String(req.params.userId));
    if (!result) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    res.status(200).json(result);
  } catch (error: unknown) {
    console.error("User detail failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "User details are temporarily unavailable." });
  }
}

export async function postUser(req: Request, res: Response): Promise<void> {
  void requireMutationSafety;
  const schema = z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(1024),
    role: z.enum(["ADMIN", "SENIOR_OFFICER", "AUDITOR", "REVIEWER", "READ_ONLY"]),
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user details." });
    return;
  }
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const user = await createUser(parsed.data);
    await prismaAudit(req.authUser.id, "USER_CREATED", user.id, "SUCCESS");
    res.status(201).json(user);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (message === "Duplicate email") {
      res.status(409).json({ error: "A user with that email already exists." });
      return;
    }
    console.error("User creation failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "User creation is temporarily unavailable." });
  }
}

export async function patchUser(req: Request, res: Response): Promise<void> {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(150).optional(),
    role: z.enum(["ADMIN", "SENIOR_OFFICER", "AUDITOR", "REVIEWER", "READ_ONLY"]).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(12).max(1024).optional(),
  }).strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user update." });
    return;
  }
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const user = await updateUser(String(req.params.userId), parsed.data, req.authUser.id);
    await prismaAudit(req.authUser.id, "USER_UPDATED", user.id, "SUCCESS");
    res.status(200).json(user);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "";
    if (["Self role change is not permitted", "Self deactivation is not permitted", "Last active administrator cannot be deactivated"].includes(message)) {
      res.status(403).json({ error: message });
      return;
    }
    if (message === "User not found") {
      res.status(404).json({ error: "User not found." });
      return;
    }
    console.error("User update failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "User update is temporarily unavailable." });
  }
}

async function prismaAudit(userId: string, action: string, target: string, outcome: string) {
  const { prisma } = await import("../config/database.js");
  await prisma.oversightAuditLog.create({ data: { userId, action, target, outcome } });
}
