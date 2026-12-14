import crypto from "node:crypto";
import { prisma } from "../config/database.js";
import { runCustodyAudit } from "../custody-audit/custody-audit.service.js";
import { verifyEvidence } from "../signatures/signature.service.js";
import { getTransferDetail } from "../transfers/transfer.service.js";
import type { CandidateAlert, DetectionCategory } from "./alert.types.js";

export function stableCandidateId(candidate: CandidateAlert): string {
  const identity = [
    candidate.category,
    candidate.evidenceId ?? "",
    candidate.eventId ?? "",
    candidate.transferId ?? "",
    candidate.institutionId ?? "",
  ].join("|");
  return `ALERT-${crypto
    .createHash("sha256")
    .update(identity, "utf8")
    .digest("hex")
    .slice(0, 32)
    .toUpperCase()}`;
}

function candidate(
  category: DetectionCategory,
  evidenceId: string,
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
  description: string,
  expected: string,
  observed: string,
  explanation: string,
  limitations: string,
  institutionId?: string,
  eventId?: string,
  transferId?: string,
): CandidateAlert {
  const value: CandidateAlert = {
    candidateId: "",
    category,
    severity,
    evidenceId,
    institutionId,
    eventId,
    transferId,
    description,
    expected,
    observed,
    explanation,
    limitations,
    isDemo: true,
  };
  value.candidateId = stableCandidateId(value);
  return value;
}

export async function previewAlertScan(evidenceId?: string) {
  const evidences = await prisma.evidenceIndex.findMany({
    where: {
      isDemo: true,
      ...(evidenceId ? { evidenceId } : {}),
    },
    select: { evidenceId: true, isDemo: true, registeringInstitutionId: true },
    orderBy: { evidenceId: "asc" },
    take: evidenceId ? 1 : 20,
  });

  const candidateAlerts: CandidateAlert[] = [];
  const excludedOperationalFindings: Array<{ evidenceId: string; code: string; reason: string }> = [];

  for (const evidence of evidences) {
    const [audit, signatureResult] = await Promise.all([
      runCustodyAudit(evidence.evidenceId),
      verifyEvidence(evidence.evidenceId),
    ]);

    if (signatureResult) {
      for (const event of signatureResult.eventResults) {
        if (!event) continue;
        if (event.cryptographicSignatureResult === "INVALID") {
          candidateAlerts.push(candidate(
            "INVALID_SIGNATURE",
            evidence.evidenceId,
            "HIGH",
            "An invalid Ed25519 event signature was detected.",
            "Signature validates against the reconstructed event hash and associated key",
            "Invalid Ed25519 signature",
            "The signature verification engine independently rejected the stored signature.",
            "This finding does not establish factual event truth or physical custody.",
            event.institutionId,
            event.eventId,
          ));
        } else if (event.cryptographicSignatureResult === "UNKNOWN_KEY") {
          candidateAlerts.push(candidate(
            "UNKNOWN_SIGNING_KEY",
            evidence.evidenceId,
            "MEDIUM",
            "The event references an unknown signing key.",
            "A known applicable institutional key",
            "Unknown signing key",
            "No referenced key could be used for independent verification.",
            "This may be a missing registry record rather than key compromise.",
            event.institutionId,
            event.eventId,
          ));
        }
      }
    }

    if (audit) {
      for (const finding of audit.findings) {
        if (finding.category === "EVENT_HASH") {
          candidateAlerts.push(candidate(
            "HASH_MISMATCH",
            evidence.evidenceId,
            "HIGH",
            finding.description,
            finding.expected ?? "Valid reconstructed SHA-256 event hash",
            finding.observed ?? "Mismatch",
            finding.explanation,
            finding.limitations,
            undefined,
            finding.relatedEventId,
            finding.relatedTransferId,
          ));
        } else if (finding.category === "HASH_CHAIN") {
          candidateAlerts.push(candidate(
            "BROKEN_HASH_CHAIN",
            evidence.evidenceId,
            "HIGH",
            finding.description,
            finding.expected ?? "Unbroken previous-hash links",
            finding.observed ?? "Broken linkage",
            finding.explanation,
            finding.limitations,
            undefined,
            finding.relatedEventId,
            finding.relatedTransferId,
          ));
        } else if (finding.code === "MISSING_REGISTRATION") {
          candidateAlerts.push(candidate(
            "MISSING_REGISTRATION",
            evidence.evidenceId,
            "CRITICAL",
            "Evidence registration is missing.",
            "One evidence registration event",
            "No registration event",
            finding.explanation,
            finding.limitations,
            evidence.registeringInstitutionId,
          ));
        } else if (finding.code === "MISSING_RECEIPT_ACKNOWLEDGEMENT") {
          candidateAlerts.push(candidate(
            "MISSING_RECEIPT_ACKNOWLEDGEMENT",
            evidence.evidenceId,
            "MEDIUM",
            "Receipt acknowledgement is missing.",
            "Receipt acknowledgement after initiation",
            "No matching acknowledgement",
            finding.explanation,
            finding.limitations,
            undefined,
            finding.relatedEventId,
            finding.relatedTransferId,
          ));
        } else if (finding.category === "CUSTODY_INTERPRETATION") {
          if (finding.code !== "CUSTODY_PENDING_RECEIPT") {
            candidateAlerts.push(candidate(
              "CUSTODY_INCONSISTENCY",
              evidence.evidenceId,
              "HIGH",
              finding.description,
              finding.expected ?? "Consistent custody interpretation",
              finding.observed ?? "Mismatch",
              finding.explanation,
              finding.limitations,
              undefined,
              finding.relatedEventId,
              finding.relatedTransferId,
            ));
          }
        } else if (finding.category === "BLOCKCHAIN_VERIFICATION") {
          if (finding.code === "COMMITMENT_MISMATCH" ||
              finding.code === "CONTRACT_CONTEXT_MISMATCH") {
            candidateAlerts.push(candidate(
              "BLOCKCHAIN_COMMITMENT_MISMATCH",
              evidence.evidenceId,
              "CRITICAL",
              finding.description,
              finding.expected ?? "Matching commitment",
              finding.observed ?? "Mismatch",
              finding.explanation,
              finding.limitations,
              undefined,
              finding.relatedEventId,
              finding.relatedTransferId,
            ));
          } else {
            excludedOperationalFindings.push({
              evidenceId: evidence.evidenceId,
              code: finding.code,
              reason: "Operational or unavailable blockchain coverage is not an integrity incident.",
            });
          }
        }
      }
    }

    for (const finding of audit?.findings ?? []) {
      if (finding.category === "EVENT_SEQUENCE" &&
          ["DUPLICATE_SEQUENCE_NUMBER", "SEQUENCE_GAP", "TIMESTAMP_ORDER_AMBIGUITY"].includes(finding.code)) {
        candidateAlerts.push(candidate(
          "INVALID_EVENT_SEQUENCE",
          evidence.evidenceId,
          "HIGH",
          finding.description,
          finding.expected ?? "Consistent evidence event sequence",
          finding.observed ?? "Invalid event sequence",
          finding.explanation,
          finding.limitations,
          undefined,
          finding.relatedEventId,
          finding.relatedTransferId,
        ));
      }
    }

    const transfers = await prisma.transferIndex.findMany({
      where: {
        evidenceId: evidence.evidenceId,
        isDemo: true,
        transferStatus: { in: ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] },
        acknowledgementTimestamp: null,
        receiptEventRef: null,
      },
      select: {
        transferId: true,
        receivingInstitutionId: true,
        initiationTimestamp: true,
      },
    });
    const timeoutHours = Number(process.env.TRANSFER_ACK_TIMEOUT_HOURS ?? 24);
    const timeoutMs = (Number.isFinite(timeoutHours) && timeoutHours > 0 ? timeoutHours : 24) * 60 * 60 * 1000;
    for (const transfer of transfers) {
      if (Date.now() - transfer.initiationTimestamp.getTime() > timeoutMs) {
        candidateAlerts.push(candidate(
          "OVERDUE_TRANSFER",
          evidence.evidenceId,
          "MEDIUM",
          "A pending transfer acknowledgement is overdue.",
          "Receipt acknowledgement within the configured demonstration period",
          "No receipt; configured period exceeded",
          "The transfer remains pending beyond the configured acknowledgement period.",
          "This is not proof of misconduct or physical evidence loss.",
          transfer.receivingInstitutionId,
          undefined,
          transfer.transferId,
        ));
      }
    }
  }

  const deduplicatedMap = new Map<string, CandidateAlert>();
  for (const item of candidateAlerts) {
    if (!deduplicatedMap.has(item.candidateId)) deduplicatedMap.set(item.candidateId, item);
  }
  const deduplicatedCandidates = Array.from(deduplicatedMap.values());

  const excludedMap = new Map<string, { evidenceId: string; code: string; reason: string }>();
  for (const item of excludedOperationalFindings) {
    excludedMap.set(`${item.evidenceId}|${item.code}`, item);
  }
  const deduplicatedExcluded = Array.from(excludedMap.values());

  const existing = await prisma.alert.findMany({
    where: {
      isDemo: true,
      ...(evidenceId ? { evidenceId } : {}),
      alertId: { in: deduplicatedCandidates.map((item) => item.candidateId) },
    },
    select: { alertId: true, status: true, detectionTimestamp: true },
  });
  const existingMap = new Map(existing.map((item) => [item.alertId, item]));

  return {
    evidenceItemsInspected: evidences.length,
    findingsDetected: deduplicatedCandidates.length,
    candidateAlerts: deduplicatedCandidates.map((item) => ({
      ...item,
      alreadyRecorded: existingMap.has(item.candidateId),
      existingStatus: existingMap.get(item.candidateId)?.status ?? null,
    })),
    existingMatchingAlerts: existing.length,
    excludedOperationalFindings: deduplicatedExcluded,
    scanTimestamp: new Date().toISOString(),
  };
}
