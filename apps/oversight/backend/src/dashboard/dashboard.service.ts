import { prisma } from "../config/database.js";
import type {
  AlertSummary,
  DashboardActivity,
  DashboardInstitution,
  DashboardResponse,
  DashboardStatistics,
} from "./dashboard.types.js";

const openAlertStatuses = ["DETECTED", "ASSIGNED", "UNDER_REVIEW", "ESCALATED"] as const;

export interface VerificationCountRow {
  verificationResult: string;
  confirmationStatus?: string;
  count: number;
}

export function buildVerificationSummary(
  blockchainRows: VerificationCountRow[],
  signatureRows: VerificationCountRow[],
) {
  const blockchain = {
    total: blockchainRows.reduce((sum, row) => sum + row.count, 0),
    successful: blockchainRows
      .filter((row) => row.verificationResult === "CONFIRMED" && row.confirmationStatus === "CONFIRMED")
      .reduce((sum, row) => sum + row.count, 0),
    failed: blockchainRows
      .filter((row) => ["MISMATCH", "FAILED", "NOT_FOUND"].includes(row.verificationResult))
      .reduce((sum, row) => sum + row.count, 0),
    unavailable: 0,
  };
  blockchain.unavailable = blockchain.total - blockchain.successful - blockchain.failed;

  const signatures = {
    total: signatureRows.reduce((sum, row) => sum + row.count, 0),
    successful: signatureRows
      .filter((row) => row.verificationResult === "VALID")
      .reduce((sum, row) => sum + row.count, 0),
    failed: signatureRows
      .filter((row) => ["INVALID", "UNKNOWN_KEY", "REVOKED_KEY", "EXPIRED_KEY"].includes(row.verificationResult))
      .reduce((sum, row) => sum + row.count, 0),
    unavailable: 0,
  };
  signatures.unavailable = signatures.total - signatures.successful - signatures.failed;

  return { blockchain, signatures };
}

export function buildAlertSummary(
  severityRows: Array<{ severity: AlertSummary["bySeverity"] extends Record<infer K, number> ? K : never; count: number }>,
  statusRows: Array<{ status: keyof AlertSummary["byStatus"]; count: number }>,
  openCount: number,
): AlertSummary {
  const bySeverity: AlertSummary["bySeverity"] = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const row of severityRows) bySeverity[row.severity] = row.count;

  const byStatus: AlertSummary["byStatus"] = {
    DETECTED: 0,
    ASSIGNED: 0,
    UNDER_REVIEW: 0,
    RESOLVED: 0,
    ESCALATED: 0,
  };
  for (const row of statusRows) byStatus[row.status] = row.count;

  return {
    totalOpen: openCount,
    noAlertsDetectionNotice:
      "Zero open alerts does not establish evidence integrity; the automatic anomaly detection engine is not implemented.",
    bySeverity,
    byStatus,
  };
}

export async function getDashboardData(): Promise<DashboardResponse> {
  const [
    institutionCount,
    evidenceCount,
    completedTransferCount,
    pendingTransferCount,
    ongoingExaminationCount,
    issuedReportEventCount,
    blockchainVerificationCount,
    signatureVerificationCount,
    openAlertCount,
    institutions,
    latestEvents,
    alertSeverityRows,
    alertStatusRows,
  ] = await Promise.all([
    prisma.institution.count(),
    prisma.evidenceIndex.count(),
    prisma.transferIndex.count({ where: { transferStatus: "ACCEPTED" } }),
    prisma.transferIndex.count({
      where: { transferStatus: { in: ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] } },
    }),
    prisma.evidenceIndex.count({ where: { workflowStatus: "UNDER_EXAMINATION" } }),
    prisma.eventIndex.count({ where: { eventType: "REPORT_ISSUANCE" } }),
    prisma.blockchainVerification.count(),
    prisma.signatureVerification.count(),
    prisma.alert.count({ where: { status: { in: [...openAlertStatuses] } } }),
    prisma.institution.findMany({
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
        lastSync: true,
        isDemo: true,
        eventInstitutions: {
          select: { timestamp: true },
          orderBy: { timestamp: "desc" },
          take: 1,
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.eventIndex.findMany({
      select: {
        eventId: true,
        eventType: true,
        evidenceId: true,
        timestamp: true,
        isDemo: true,
        institutionId: true,
        institution: { select: { name: true } },
      },
      orderBy: { timestamp: "desc" },
      take: 10,
    }),
    prisma.alert.groupBy({
      by: ["severity"],
      where: { status: { in: [...openAlertStatuses] } },
      _count: { _all: true },
    }),
    prisma.alert.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const [
    blockchainSuccessful,
    blockchainFailed,
    blockchainUnavailable,
    signatureSuccessful,
    signatureFailed,
    signatureUnavailable,
  ] = await Promise.all([
    prisma.blockchainVerification.count({
      where: { verificationResult: "CONFIRMED", confirmationStatus: "CONFIRMED" },
    }),
    prisma.blockchainVerification.count({
      where: { verificationResult: { in: ["MISMATCH", "FAILED", "NOT_FOUND"] } },
    }),
    prisma.blockchainVerification.count({
      where: { verificationResult: { in: ["PENDING", "UNABLE_TO_VERIFY"] } },
    }),
    prisma.signatureVerification.count({ where: { verificationResult: "VALID" } }),
    prisma.signatureVerification.count({
      where: { verificationResult: { in: ["INVALID", "UNKNOWN_KEY", "REVOKED_KEY", "EXPIRED_KEY"] } },
    }),
    prisma.signatureVerification.count({ where: { verificationResult: "UNABLE_TO_VERIFY" } }),
  ]);

  const statistics: DashboardStatistics = {
    institutions: institutionCount,
    evidenceItems: evidenceCount,
    completedTransfers: completedTransferCount,
    pendingTransfers: pendingTransferCount,
    ongoingExaminations: ongoingExaminationCount,
    issuedReportEvents: issuedReportEventCount,
    blockchainVerificationRecords: blockchainVerificationCount,
    signatureVerificationRecords: signatureVerificationCount,
    openAlerts: openAlertCount,
    verificationChecks: {
      blockchain: {
        total: blockchainVerificationCount,
        successful: blockchainSuccessful,
        failed: blockchainFailed,
        unavailable: blockchainVerificationCount - blockchainSuccessful - blockchainFailed,
      },
      signatures: {
        total: signatureVerificationCount,
        successful: signatureSuccessful,
        failed: signatureFailed,
        unavailable: signatureVerificationCount - signatureSuccessful - signatureFailed,
      },
    },
  };

  const institutionRows: DashboardInstitution[] = institutions.map((institution) => ({
    institutionId: institution.id,
    institutionName: institution.name,
    institutionType: institution.type,
    connectivityStatus: institution.status,
    lastSynchronizationTimestamp: institution.lastSync?.toISOString() ?? null,
    latestRecordedActivity: institution.eventInstitutions[0]?.timestamp.toISOString() ?? null,
    isDemo: institution.isDemo,
  }));

  const recentActivity: DashboardActivity[] = latestEvents.map((event) => ({
    eventId: event.eventId,
    eventType: event.eventType,
    evidenceId: event.evidenceId,
    institutionId: event.institutionId,
    institutionName: event.institution.name,
    timestamp: event.timestamp.toISOString(),
    isDemo: event.isDemo,
    sourceReportedStatus: "source-recorded-unverified",
  }));

  const severityCounts: AlertSummary["bySeverity"] = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
  };
  for (const row of alertSeverityRows) {
    severityCounts[row.severity] = row._count._all;
  }

  const statusCounts: AlertSummary["byStatus"] = {
    DETECTED: 0,
    ASSIGNED: 0,
    UNDER_REVIEW: 0,
    RESOLVED: 0,
    ESCALATED: 0,
  };
  for (const row of alertStatusRows) {
    statusCounts[row.status] = row._count._all;
  }

  const alerts: AlertSummary = {
    totalOpen: openAlertCount,
    noAlertsDetectionNotice:
      "Zero open alerts does not establish evidence integrity; the automatic anomaly detection engine is not implemented.",
    bySeverity: severityCounts,
    byStatus: statusCounts,
  };

  return {
    statistics,
    institutions: institutionRows,
    recentActivity,
    alerts,
    limitations: {
      institutionalConnectivity:
        "Stored status values are database records, not live connectivity measurements.",
      blockchainConnectivity:
        "No blockchain transaction is represented as confirmed by this endpoint.",
      signatureVerification:
        "Seeded signature records are fixtures and are not claimed as independently verified.",
      alertDetection:
        "Automatic anomaly detection is not implemented; zero alerts is not evidence of integrity.",
    },
    generatedAt: new Date().toISOString(),
  };
}
