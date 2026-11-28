import { prisma } from "../config/database.js";
import type {
  InstitutionActivityItem,
  InstitutionActivityResponse,
  InstitutionDetail,
  InstitutionListItem,
} from "./institution.types.js";

const openAlertStatuses = ["DETECTED", "ASSIGNED", "UNDER_REVIEW", "ESCALATED"] as const;
const pendingTransferStatuses = ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] as const;

export async function listInstitutions(): Promise<InstitutionListItem[]> {
  const institutions = await prisma.institution.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          evidenceRegistered: true,
          evidenceCustodied: true,
          eventInstitutions: true,
          transfersReceived: true,
          transfersSent: true,
          alerts: true,
        },
      },
      eventInstitutions: {
        select: { timestamp: true },
        orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
        take: 1,
      },
    },
  });

  const institutionIds = institutions.map((institution) => institution.id);
  const openAlertCounts = await prisma.alert.groupBy({
    by: ["institutionId"],
    where: {
      institutionId: { in: institutionIds },
      status: { in: [...openAlertStatuses] },
    },
    _count: { _all: true },
  });
  const openAlertMap = new Map(
    openAlertCounts
      .filter((row) => row.institutionId !== null)
      .map((row) => [row.institutionId as string, row._count._all]),
  );

  return institutions.map((institution) => ({
    institutionId: institution.id,
    institutionName: institution.name,
    institutionType: institution.type,
    storedConnectivityStatus: institution.status,
    lastSynchronizationTimestamp: institution.lastSync?.toISOString() ?? null,
    isDemo: institution.isDemo,
    registeredEvidenceCount: institution._count.evidenceRegistered,
    recordedCustodianEvidenceCount: institution._count.evidenceCustodied,
    custodyEventCount: institution._count.eventInstitutions,
    incomingTransferCount: institution._count.transfersReceived,
    outgoingTransferCount: institution._count.transfersSent,
    openAlertCount: openAlertMap.get(institution.id) ?? 0,
    latestRecordedActivity: institution.eventInstitutions[0]?.timestamp.toISOString() ?? null,
  }));
}

export async function getInstitutionDetail(institutionId: string): Promise<InstitutionDetail | null> {
  const institution = await prisma.institution.findUnique({
    where: { id: institutionId },
  });
  if (!institution) return null;

  const [
    registeredEvidence,
    recordedCurrentCustodian,
    incomingTransfers,
    outgoingTransfers,
    incomingPending,
    outgoingPending,
    recordedCustodyEvents,
    publicKeys,
    openAlerts,
    severityRows,
    statusRows,
    recentEvents,
  ] = await Promise.all([
    prisma.evidenceIndex.count({ where: { registeringInstitutionId: institutionId } }),
    prisma.evidenceIndex.count({ where: { currentCustodianId: institutionId } }),
    prisma.transferIndex.count({ where: { receivingInstitutionId: institutionId } }),
    prisma.transferIndex.count({ where: { sendingInstitutionId: institutionId } }),
    prisma.transferIndex.count({
      where: { receivingInstitutionId: institutionId, transferStatus: { in: [...pendingTransferStatuses] } },
    }),
    prisma.transferIndex.count({
      where: { sendingInstitutionId: institutionId, transferStatus: { in: [...pendingTransferStatuses] } },
    }),
    prisma.eventIndex.count({ where: { institutionId } }),
    prisma.institutionKey.findMany({
      where: { institutionId },
      select: {
        id: true,
        algorithm: true,
        keyVersion: true,
        validFrom: true,
        validUntil: true,
        status: true,
        isDemo: true,
      },
      orderBy: [{ keyVersion: "desc" }, { registeredAt: "desc" }],
    }),
    prisma.alert.count({
      where: { institutionId, status: { in: [...openAlertStatuses] } },
    }),
    prisma.alert.groupBy({
      by: ["severity"],
      where: { institutionId, status: { in: [...openAlertStatuses] } },
      _count: { _all: true },
    }),
    prisma.alert.groupBy({
      by: ["status"],
      where: { institutionId },
      _count: { _all: true },
    }),
    prisma.eventIndex.findMany({
      where: { institutionId },
      select: {
        eventId: true,
        eventType: true,
        evidenceId: true,
        timestamp: true,
        sourceInstitutionId: true,
        isDemo: true,
        sourceInstitution: { select: { name: true } },
      },
      orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
      take: 10,
    }),
  ]);

  const severityCounts: InstitutionDetail["alertSummary"]["bySeverity"] = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  for (const row of severityRows) severityCounts[row.severity] = row._count._all;

  const statusCounts: InstitutionDetail["alertSummary"]["byStatus"] = {
    DETECTED: 0,
    ASSIGNED: 0,
    UNDER_REVIEW: 0,
    RESOLVED: 0,
    ESCALATED: 0,
  };
  for (const row of statusRows) statusCounts[row.status] = row._count._all;

  const recentActivity: InstitutionActivityItem[] = recentEvents.map((event) => ({
    eventId: event.eventId,
    eventType: event.eventType,
    evidenceId: event.evidenceId,
    timestamp: event.timestamp.toISOString(),
    sourceInstitutionId: event.sourceInstitutionId,
    sourceInstitutionName: event.sourceInstitution.name,
    isDemo: event.isDemo,
  }));

  return {
    institution: {
      institutionId: institution.id,
      institutionName: institution.name,
      institutionType: institution.type,
      storedConnectivityStatus: institution.status,
      lastSynchronizationTimestamp: institution.lastSync?.toISOString() ?? null,
      isDemo: institution.isDemo,
    },
    evidenceStatistics: {
      registered: registeredEvidence,
      recordedCurrentCustodian: recordedCurrentCustodian,
    },
    transferStatistics: {
      incoming: incomingTransfers,
      outgoing: outgoingTransfers,
      incomingPending,
      outgoingPending,
    },
    eventStatistics: {
      recordedCustodyEvents,
    },
    publicKeys: publicKeys.map((key) => ({
      keyId: key.id,
      algorithm: key.algorithm,
      version: key.keyVersion,
      validFrom: key.validFrom.toISOString(),
      validUntil: key.validUntil?.toISOString() ?? null,
      storedStatus: key.status,
      isDemo: key.isDemo,
    })),
    alertSummary: {
      openCount: openAlerts,
      bySeverity: severityCounts,
      byStatus: statusCounts,
    },
    recentActivity,
    dataProvenance: {
      source: "oversight_database",
      isDemo: institution.isDemo,
    },
    limitations: {
      storedStatus:
        "The stored status is a database value and is not an independent live connectivity measurement.",
      liveApi:
        "A live institutional API health check has not been implemented; no external URL is probed.",
      publicKeyVerification:
        "Public-key registry entries are stored records and do not establish independent identity verification.",
    },
  };
}

export interface ActivityQuery {
  page: number;
  pageSize: number;
  eventType?: "EVIDENCE_REGISTRATION" | "TRANSFER_INITIATION" | "RECEIPT_ACKNOWLEDGEMENT" | "TRANSFER_REJECTION" | "EXAMINATION_START" | "EXAMINATION_COMPLETION" | "REPORT_ISSUANCE";
  dateFrom?: Date;
  dateTo?: Date;
}

export async function getInstitutionActivity(
  institutionId: string,
  query: ActivityQuery,
): Promise<InstitutionActivityResponse | null> {
  const institution = await prisma.institution.findUnique({
    where: { id: institutionId },
    select: { id: true, isDemo: true },
  });
  if (!institution) return null;

  const where = {
    institutionId,
    ...(query.eventType ? { eventType: query.eventType } : {}),
    ...(
      query.dateFrom || query.dateTo
        ? {
            timestamp: {
              ...(query.dateFrom ? { gte: query.dateFrom } : {}),
              ...(query.dateTo ? { lte: query.dateTo } : {}),
            },
          }
        : {}
    ),
  };

  const [totalItems, events] = await Promise.all([
    prisma.eventIndex.count({ where }),
    prisma.eventIndex.findMany({
      where,
      select: {
        eventId: true,
        eventType: true,
        evidenceId: true,
        timestamp: true,
        sourceInstitutionId: true,
        isDemo: true,
        sourceInstitution: { select: { name: true } },
      },
      orderBy: [{ timestamp: "desc" }, { eventId: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  const data: InstitutionActivityItem[] = events.map((event) => ({
    eventId: event.eventId,
    eventType: event.eventType,
    evidenceId: event.evidenceId,
    timestamp: event.timestamp.toISOString(),
    sourceInstitutionId: event.sourceInstitutionId,
    sourceInstitutionName: event.sourceInstitution.name,
    isDemo: event.isDemo,
  }));

  return {
    institutionId,
    data,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
    isDemo: institution.isDemo,
  };
}
