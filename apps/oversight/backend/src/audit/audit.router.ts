import { Router } from "express";
import { prisma } from "../config/database.js";
import { z } from "zod";

const auditRouter = Router();

auditRouter.get("/", async (req, res) => {
  const schema = z.object({
    userId: z.string().trim().min(1).max(64).optional(),
    action: z.string().trim().min(1).max(128).optional(),
    outcome: z.string().trim().min(1).max(64).optional(),
    dateFrom: z.iso.datetime().optional(),
    dateTo: z.iso.datetime().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  }).superRefine((value, ctx) => {
    if (value.dateFrom && value.dateTo && new Date(value.dateFrom) > new Date(value.dateTo)) {
      ctx.addIssue({ code: "custom", message: "dateFrom must be earlier than or equal to dateTo", path: ["dateFrom"] });
    }
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid audit log query." });
    return;
  }
  try {
    const where = {
      ...(parsed.data.userId ? { userId: parsed.data.userId } : {}),
      ...(parsed.data.action ? { action: { contains: parsed.data.action, mode: "insensitive" as const } } : {}),
      ...(parsed.data.outcome ? { outcome: parsed.data.outcome } : {}),
      ...(parsed.data.dateFrom || parsed.data.dateTo
        ? {
            timestamp: {
              ...(parsed.data.dateFrom ? { gte: new Date(parsed.data.dateFrom) } : {}),
              ...(parsed.data.dateTo ? { lte: new Date(parsed.data.dateTo) } : {}),
            },
          }
        : {}),
    };
    const [totalItems, logs] = await Promise.all([
      prisma.oversightAuditLog.count({ where }),
      prisma.oversightAuditLog.findMany({
        where,
        select: {
          id: true,
          userId: true,
          action: true,
          target: true,
          outcome: true,
          timestamp: true,
        },
        orderBy: [{ timestamp: "desc" }, { id: "desc" }],
        skip: (parsed.data.page - 1) * parsed.data.pageSize,
        take: parsed.data.pageSize,
      }),
    ]);
    res.status(200).json({
      data: logs,
      pagination: {
        page: parsed.data.page,
        pageSize: parsed.data.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / parsed.data.pageSize),
      },
    });
  } catch (error: unknown) {
    console.error("Audit log query failed", error instanceof Error ? error.message : "Unknown error");
    res.status(503).json({ error: "Audit logs are temporarily unavailable." });
  }
});

export default auditRouter;
