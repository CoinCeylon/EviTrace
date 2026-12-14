import crypto from "node:crypto";
import { prisma } from "../config/database.js";
import { runCustodyAudit } from "../custody-audit/custody-audit.service.js";
import { verifyEvidence } from "../signatures/signature.service.js";
import { verifyEvidenceBlockchain } from "../blockchain/blockchain.service.js";
import { getInstitutionDetail, getInstitutionActivity } from "../institutions/institution.service.js";
import { getAlertDetail } from "../alerts/alert.service.js";
import { getTransferSummary } from "../transfers/transfer.service.js";
import type { ReportMetadata, ReportType } from "./report.types.js";

export interface ReportUser {
  id: string;
  fullName: string;
  role: string;
}

export function canonicalReportDigest(report: unknown): string {
  const canonicalStringify = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalStringify(record[key])}`,
    ).join(",")}}`;
  };
  return crypto.createHash("sha256").update(canonicalStringify(report), "utf8").digest("hex");
}

function metadata(
  reportType: ReportType,
  subjectIdentifier: string,
  user: ReportUser,
  syntheticDataIndicator: boolean,
  verificationCoverage: string,
  limitations: string[],
  reportData: unknown,
  dateFrom?: string,
  dateTo?: string,
): ReportMetadata {
  const generatedAtUtc = new Date().toISOString();
  const identity = [
    reportType,
    subjectIdentifier,
    generatedAtUtc,
    user.id,
  ].join("|");
  const reportReference = `EVR-${crypto.createHash("sha256").update(identity, "utf8").digest("hex").slice(0, 16).toUpperCase()}`;
  const provisionalData = {
    reportType,
    subjectIdentifier,
    generatedAtUtc,
    user,
    reportData,
  };
  return {
    reportType,
    reportReference,
    generatedAtUtc,
    generatedBy: {
      userId: user.id,
      fullName: user.fullName,
      role: user.role,
    },
    subjectIdentifier,
    applicableDateRange: {
      dateFrom: dateFrom ?? null,
      dateTo: dateTo ?? null,
    },
    syntheticDataIndicator,
    schemaVersion: "evitrace-report-v1",
    verificationCoverage,
    limitations,
    dataDigestSha256: canonicalReportDigest(provisionalData),
  };
}

export async function generateEvidenceReport(evidenceId: string, user: ReportUser) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: {
      evidenceId: true,
      caseId: true,
      evidenceType: true,
      registeringInstitutionId: true,
      registeringInstitution: { select: { name: true } },
      currentCustodianId: true,
      currentCustodian: { select: { name: true } },
      workflowStatus: true,
      registrationTimestamp: true,
      provenance: true,
      isDemo: true,
    },
  });
  if (!evidence) return null;
  const [custody, signatures, blockchain, transfers, alerts] = await Promise.all([
    runCustodyAudit(evidenceId),
    verifyEvidence(evidenceId),
    verifyEvidenceBlockchain(evidenceId),
    prisma.transferIndex.findMany({
      where: { evidenceId },
      select: {
        transferId: true,
        sendingInstitutionId: true,
        receivingInstitutionId: true,
        transferStatus: true,
        initiationTimestamp: true,
        acknowledgementTimestamp: true,
        initiationEventRef: true,
        receiptEventRef: true,
        isDemo: true,
      },
      orderBy: [{ initiationTimestamp: "asc" }, { transferId: "asc" }],
    }),
    prisma.alert.findMany({
      where: { evidenceId },
      select: { alertId: true, category: true, severity: true, status: true, description: true, detectionTimestamp: true },
      orderBy: { detectionTimestamp: "desc" },
    }),
  ]);
  const reportData = {
    evidence,
    custody,
    signatureVerification: signatures,
    blockchainVerification: blockchain,
    transfers,
    persistedAlerts: alerts,
  };
  return {
    metadata: metadata(
      "EVIDENCE_INTEGRITY_AUDIT",
      evidenceId,
      user,
      evidence.isDemo,
      custody
        ? `Local custody: ${custody.overallClassification}; signature checks: ${signatures?.overallSignatureCoverage ?? "UNAVAILABLE"}; blockchain: ${blockchain?.overallCoverage ?? "UNAVAILABLE"}`
        : "UNAVAILABLE",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "Local hash and custody results do not establish physical possession or legal admissibility.",
        "Blockchain commitment verification remains unavailable unless independently finalized.",
        "The report digest is a data-snapshot digest, not a signature or PDF-byte hash.",
      ],
      reportData,
    ),
    reportData,
  };
}

export async function generateCustodyReport(evidenceId: string, user: ReportUser) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: { evidenceId: true, isDemo: true, registeringInstitutionId: true, currentCustodianId: true, workflowStatus: true },
  });
  if (!evidence) return null;
  const [custody, transfers] = await Promise.all([
    runCustodyAudit(evidenceId),
    prisma.transferIndex.findMany({
      where: { evidenceId },
      select: {
        transferId: true,
        sendingInstitutionId: true,
        receivingInstitutionId: true,
        initiationTimestamp: true,
        acknowledgementTimestamp: true,
        transferStatus: true,
        isDemo: true,
      },
      orderBy: [{ initiationTimestamp: "asc" }, { transferId: "asc" }],
    }),
  ]);
  const reportData = { evidence, custody, transfers };
  return {
    metadata: metadata(
      "CHAIN_OF_CUSTODY",
      evidenceId,
      user,
      evidence.isDemo,
      custody?.overallClassification ?? "UNAVAILABLE",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "Recorded handover fields do not prove physical custody.",
      ],
      reportData,
    ),
    reportData,
  };
}

export async function generateIncidentReport(alertId: string, user: ReportUser) {
  const alert = await getAlertDetail(alertId);
  if (!alert) return null;
  return {
    metadata: metadata(
      "INCIDENT_INVESTIGATION",
      alertId,
      user,
      alert.isDemo,
      "Persisted incident review history",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "An administrative resolution does not repair or rewrite original evidence.",
      ],
      { alert },
    ),
    reportData: { alert },
  };
}

export async function generateInstitutionReport(
  institutionId: string,
  dateFrom: string | undefined,
  dateTo: string | undefined,
  user: ReportUser,
) {
  const institution = await getInstitutionDetail(institutionId);
  if (!institution) return null;
  const activity = await getInstitutionActivity(institutionId, {
    page: 1,
    pageSize: 100,
    dateFrom: dateFrom ? new Date(dateFrom) : undefined,
    dateTo: dateTo ? new Date(dateTo) : undefined,
  });
  const reportData = { institution, activity };
  return {
    metadata: metadata(
      "INSTITUTION_COMPLIANCE",
      institutionId,
      user,
      institution.dataProvenance.isDemo,
      "Stored institutional and transfer records",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "No compliance score or legal compliance certification is calculated.",
      ],
      reportData,
      dateFrom,
      dateTo,
    ),
    reportData,
  };
}

export async function generateBlockchainReport(evidenceId: string, user: ReportUser) {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: { evidenceId: true, caseId: true, isDemo: true, provenance: true },
  });
  if (!evidence) return null;
  const blockchain = await verifyEvidenceBlockchain(evidenceId);
  const reportData = { evidence, blockchain };
  return {
    metadata: metadata(
      "BLOCKCHAIN_VERIFICATION",
      evidenceId,
      user,
      evidence.isDemo,
      blockchain?.overallCoverage ?? "UNAVAILABLE",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "The repository lacks a finalized commitment protocol and deployed contract context.",
        "No transaction or commitment is claimed verified unless genuine independent lookup and protocol comparison succeed.",
      ],
      reportData,
    ),
    reportData,
  };
}

export async function generateExecutiveReport(
  dateFrom: string | undefined,
  dateTo: string | undefined,
  user: ReportUser,
) {
  const timestampFilter = dateFrom || dateTo
    ? {
        ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
        ...(dateTo ? { lte: new Date(dateTo) } : {}),
      }
    : undefined;
  const [institutions, evidence, custodyEvents, transferSummary, alertSummary] = await Promise.all([
    prisma.institution.count(),
    prisma.evidenceIndex.count({ where: timestampFilter ? { registrationTimestamp: timestampFilter } : {} }),
    prisma.eventIndex.count({ where: timestampFilter ? { timestamp: timestampFilter } : {} }),
    getTransferSummary(),
    prisma.alert.groupBy({
      by: ["category"],
      _count: { _all: true },
    }).then(async (categories) => {
      const severity = await prisma.alert.groupBy({ by: ["severity"], _count: { _all: true } });
      const status = await prisma.alert.groupBy({ by: ["status"], _count: { _all: true } });
      return {
        category: Object.fromEntries(categories.map((row) => [row.category, row._count._all])),
        severity: Object.fromEntries(severity.map((row) => [row.severity, row._count._all])),
        status: Object.fromEntries(status.map((row) => [row.status, row._count._all])),
      };
    }),
  ]);
  const reportData = {
    institutions,
    evidence,
    custodyEvents,
    transferSummary,
    persistedAlerts: alertSummary,
  };
  return {
    metadata: metadata(
      "EXECUTIVE_OVERSIGHT_SUMMARY",
      "SYSTEM",
      user,
      true,
      "Persisted database counts and bounded on-demand availability",
      [
        "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
        "Counts are persisted or bounded database aggregates, not legal compliance findings.",
        "New verification results are distinguished from persisted alert records.",
      ],
      reportData,
      dateFrom,
      dateTo,
    ),
    reportData,
  };
}
