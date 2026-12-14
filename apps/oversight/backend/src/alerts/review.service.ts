import { z } from "zod";
import { prisma } from "../config/database.js";

export const alertActionSchema = z.object({
  action: z.enum(["ASSIGN", "UNDER_REVIEW", "ESCALATE", "RESOLVE", "NOTE"]),
  notes: z.string().trim().min(3).max(2000).optional(),
  assignedReviewerId: z.string().trim().min(1).max(64).optional(),
}).strict();

export async function applyAlertReview(
  alertId: string,
  action: "ASSIGN" | "UNDER_REVIEW" | "ESCALATE" | "RESOLVE" | "NOTE",
  notes: string | undefined,
  assignedReviewerId: string | undefined,
  actingUser: { id: string; role: string },
) {
  return prisma.$transaction(async (tx) => {
    const alert = await tx.alert.findUnique({
      where: { alertId },
      select: { alertId: true, status: true, assignedReviewerId: true },
    });
    if (!alert) return { status: 404 as const, message: "Alert not found." };

    let newStatus = alert.status;
    if (action === "ASSIGN") {
      if (!["ADMIN", "SENIOR_OFFICER"].includes(actingUser.role)) {
        return { status: 403 as const, message: "You cannot assign alerts." };
      }
      if (!assignedReviewerId) return { status: 400 as const, message: "Assigned reviewer is required." };
      if (alert.status !== "DETECTED") return { status: 409 as const, message: "Only detected alerts can be assigned." };
      const reviewer = await tx.user.findUnique({
        where: { id: assignedReviewerId },
        select: { id: true, role: true, isActive: true },
      });
      if (!reviewer || !reviewer.isActive || !["SENIOR_OFFICER", "AUDITOR", "REVIEWER"].includes(reviewer.role)) {
        return { status: 400 as const, message: "Assignment requires an active eligible reviewer." };
      }
      newStatus = "ASSIGNED";
    } else if (action === "UNDER_REVIEW") {
      if (alert.assignedReviewerId !== actingUser.id && !["ADMIN", "SENIOR_OFFICER"].includes(actingUser.role)) {
        return { status: 403 as const, message: "You are not assigned to this alert." };
      }
      if (alert.status !== "ASSIGNED") return { status: 409 as const, message: "Alert must be assigned before review." };
      newStatus = "UNDER_REVIEW";
    } else if (action === "ESCALATE") {
      if (!notes) return { status: 400 as const, message: "Escalation requires a note." };
      if (!["UNDER_REVIEW", "ASSIGNED"].includes(alert.status)) return { status: 409 as const, message: "Invalid escalation state." };
      newStatus = "ESCALATED";
    } else if (action === "RESOLVE") {
      if (!notes) return { status: 400 as const, message: "Resolution requires a note." };
      if (!["UNDER_REVIEW", "ESCALATED", "ASSIGNED"].includes(alert.status)) return { status: 409 as const, message: "Alert cannot be resolved from this state." };
      if (!["ADMIN", "SENIOR_OFFICER", "AUDITOR"].includes(actingUser.role)) return { status: 403 as const, message: "You cannot resolve alerts." };
      newStatus = "RESOLVED";
    } else if (action === "NOTE") {
      if (!notes) return { status: 400 as const, message: "A note is required." };
    }

    await tx.alert.update({
      where: { alertId },
      data: {
        status: newStatus,
        ...(action === "ASSIGN" ? { assignedReviewerId } : {}),
        updatedAt: new Date(),
      },
    });
    await tx.alertReview.create({
      data: {
        alertId,
        reviewerId: actingUser.id,
        action: action === "UNDER_REVIEW" ? "REQUEST_INFORMATION" : action,
        notes: notes ?? null,
        previousStatus: alert.status,
        newStatus,
      },
    });
    await tx.oversightAuditLog.create({
      data: {
        userId: actingUser.id,
        action: `ALERT_${action}`,
        target: alertId,
        outcome: "SUCCESS",
      },
    });
    return { status: 200 as const, alertId, previousStatus: alert.status, newStatus };
  });
}
