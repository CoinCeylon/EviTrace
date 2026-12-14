import { prisma } from "../config/database.js";
import { previewAlertScan } from "./detection.service.js";

export async function listAlerts(filters: {
  alertId?: string;
  evidenceId?: string;
  institutionId?: string;
  category?: string;
  severity?: string;
  status?: string;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
  page: number;
  pageSize: number;
}) {
  const where = {
    ...(filters.alertId ? { alertId: { contains: filters.alertId } } : {}),
    ...(filters.evidenceId ? { evidenceId: filters.evidenceId } : {}),
    ...(filters.institutionId ? { institutionId: filters.institutionId } : {}),
    ...(filters.category ? { category: filters.category as never } : {}),
    ...(filters.severity ? { severity: filters.severity as never } : {}),
    ...(filters.status ? { status: filters.status as never } : {}),
    ...(filters.dateFrom || filters.dateTo
      ? {
          detectionTimestamp: {
            ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
            ...(filters.dateTo ? { lte: filters.dateTo } : {}),
          },
        }
      : {}),
    ...(filters.search
      ? {
          OR: [
            { alertId: { contains: filters.search, mode: "insensitive" as const } },
            { description: { contains: filters.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [totalItems, alerts] = await Promise.all([
    prisma.alert.count({ where }),
    prisma.alert.findMany({
      where,
      select: {
        alertId: true,
        category: true,
        severity: true,
        evidenceId: true,
        eventId: true,
        transferId: true,
        institutionId: true,
        institution: { select: { name: true } },
        detectionTimestamp: true,
        status: true,
        assignedReviewerId: true,
        assignedReviewer: { select: { id: true, fullName: true } },
        isDemo: true,
        description: true,
      },
      orderBy: [{ detectionTimestamp: "desc" }, { alertId: "desc" }],
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
    }),
  ]);
  return {
    data: alerts,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / filters.pageSize),
    },
  };
}

export async function getAlertSummary() {
  const [severityRows, statusRows, categoryRows] = await Promise.all([
    prisma.alert.groupBy({ by: ["severity"], _count: { _all: true } }),
    prisma.alert.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.alert.groupBy({ by: ["category"], _count: { _all: true } }),
  ]);
  const openStatuses = ["DETECTED", "ASSIGNED", "UNDER_REVIEW", "ESCALATED"];
  const open = await prisma.alert.count({ where: { status: { in: openStatuses as never } } });
  const resolved = await prisma.alert.count({ where: { status: "RESOLVED" } });
  return {
    severity: Object.fromEntries(severityRows.map((row) => [row.severity, row._count._all])),
    status: Object.fromEntries(statusRows.map((row) => [row.status, row._count._all])),
    category: Object.fromEntries(categoryRows.map((row) => [row.category, row._count._all])),
    open,
    resolved,
  };
}

export async function getAlertDetail(alertId: string) {
  const alert = await prisma.alert.findUnique({
    where: { alertId },
    select: {
      alertId: true,
      category: true,
      severity: true,
      evidenceId: true,
      eventId: true,
      transferId: true,
      institutionId: true,
      institution: { select: { id: true, name: true } },
      detectionTimestamp: true,
      description: true,
      supportingDetails: true,
      status: true,
      assignedReviewerId: true,
      assignedReviewer: { select: { id: true, fullName: true } },
      isDemo: true,
      reviews: {
        select: {
          reviewId: true,
          action: true,
          notes: true,
          previousStatus: true,
          newStatus: true,
          timestamp: true,
          reviewerId: true,
        },
        orderBy: { timestamp: "desc" },
      },
    },
  });
  return alert;
}

export async function persistScan(evidenceId?: string) {
  if (process.env.ALERT_PERSISTENCE_ENABLED?.trim().toLowerCase() !== "true") {
    return { enabled: false, persisted: 0, existing: 0 };
  }
  const preview = await previewAlertScan(evidenceId);
  let persisted = 0;
  let existing = 0;
  await prisma.$transaction(async (tx) => {
    for (const candidate of preview.candidateAlerts) {
      const found = await tx.alert.findUnique({
        where: { alertId: candidate.candidateId },
        select: { alertId: true },
      });
      if (found) {
        existing += 1;
        continue;
      }
      await tx.alert.create({
        data: {
          alertId: candidate.candidateId,
          category: ({
            INVALID_SIGNATURE: "INVALID_SIGNATURE",
            HASH_MISMATCH: "HASH_MISMATCH",
            BROKEN_HASH_CHAIN: "HASH_MISMATCH",
            INVALID_EVENT_SEQUENCE: "INVALID_EVENT_SEQUENCE",
            MISSING_REGISTRATION: "INVALID_EVENT_SEQUENCE",
            MISSING_RECEIPT_ACKNOWLEDGEMENT: "MISSING_ACKNOWLEDGEMENT",
            OVERDUE_TRANSFER: "MISSING_ACKNOWLEDGEMENT",
            INCORRECT_RECEIVING_INSTITUTION: "INVALID_EVENT_SEQUENCE",
            CUSTODY_INCONSISTENCY: "INVALID_EVENT_SEQUENCE",
            UNKNOWN_SIGNING_KEY: "UNKNOWN_SIGNING_KEY",
            INVALID_OR_REVOKED_KEY: "INVALID_SIGNATURE",
            BLOCKCHAIN_COMMITMENT_MISMATCH: "BLOCKCHAIN_MISMATCH",
          } as const)[candidate.category],
          severity: candidate.severity,
          evidenceId: candidate.evidenceId,
          eventId: candidate.eventId,
          transferId: candidate.transferId,
          institutionId: candidate.institutionId,
          description: candidate.description,
          supportingDetails: {
            expected: candidate.expected,
            observed: candidate.observed,
            explanation: candidate.explanation,
            limitations: candidate.limitations,
            calculatedAt: preview.scanTimestamp,
          },
          status: "DETECTED",
          isDemo: candidate.isDemo,
        },
      });
      persisted += 1;
    }
  });
  return { enabled: true, persisted, existing };
}
