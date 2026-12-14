import crypto from "node:crypto";
import { sha256Canonical } from "../custody-audit/canonical.js";
import { createOversightBlockchainProvider, type ReadOnlyBlockchainProvider } from "./provider.js";
import type { BlockchainFinding, BlockchainOverallState } from "./blockchain.types.js";

export interface BlockchainEventInput {
  eventId: string;
  evidenceId: string;
  institutionId: string;
  eventType: string;
  timestamp: Date;
  sequenceNumber: number;
  previousEventHash: string | null;
  currentEventHash: string;
  canonicalPayload: unknown;
  cardanoTransactionRef: string | null;
  isDemo: boolean;
}

export interface BlockchainEventResult {
  eventId: string;
  evidenceId: string;
  institutionId: string;
  eventType: string;
  recordedTransactionReference: string | null;
  recordedHash: string;
  reconstructedHash: string | null;
  localHashIntegrity: "VALID" | "MISMATCH" | "MISSING" | "INVALID_FORMAT";
  transactionReferenceAvailability: "AVAILABLE" | "MISSING" | "INVALID";
  transactionLookup:
    | "NOT_CONFIGURED"
    | "FOUND"
    | "NOT_FOUND"
    | "NETWORK_MISMATCH"
    | "PROVIDER_UNAVAILABLE"
    | "NOT_ATTEMPTED";
  commitmentComparison:
    | "VERIFIED"
    | "MISMATCH"
    | "COMMITMENT_NOT_FOUND"
    | "UNAVAILABLE";
  confirmationStatus: "CONFIRMED" | "PENDING" | "UNAVAILABLE";
  blockReference: string | null;
  blockHeight: number | null;
  slot: number | null;
  confirmations: number | null;
  expectedCommitment: null;
  observedCommitment: null;
  relevantContractContext: "UNAVAILABLE";
  overallAssessment: BlockchainOverallState;
  findings: BlockchainFinding[];
  limitations: string[];
}

export async function verifyBlockchainEvent(
  event: BlockchainEventInput,
  provider: ReadOnlyBlockchainProvider = createOversightBlockchainProvider(),
): Promise<BlockchainEventResult> {
  const findings: BlockchainFinding[] = [];
  const limitations = [
    "No finalized EviTrace Cardano commitment protocol is configured.",
    "Existing event hashes are not assumed to be anchored on-chain.",
    "Transaction inclusion is not commitment verification.",
  ];

  let localHashIntegrity: "VALID" | "MISMATCH" | "MISSING" | "INVALID_FORMAT" = "VALID";
  let reconstructedHash: string | null = null;
  if (!event.currentEventHash || !/^[a-f0-9]{64}$/i.test(event.currentEventHash)) {
    localHashIntegrity = event.currentEventHash ? "INVALID_FORMAT" : "MISSING";
  } else if (event.canonicalPayload && typeof event.canonicalPayload === "object" &&
      !Array.isArray(event.canonicalPayload)) {
    const payload = event.canonicalPayload as Record<string, unknown>;
    const matches =
      payload.event_id === event.eventId &&
      payload.evidence_id === event.evidenceId &&
      payload.event_type === event.eventType &&
      payload.institution_id === event.institutionId &&
      payload.timestamp === event.timestamp.toISOString() &&
      payload.sequence_number === event.sequenceNumber &&
      payload.previous_event_hash === event.previousEventHash;
    if (!matches) {
      localHashIntegrity = "MISMATCH";
    } else {
      reconstructedHash = sha256Canonical(payload);
      if (reconstructedHash !== event.currentEventHash.toLowerCase()) {
        localHashIntegrity = "MISMATCH";
      }
    }
  } else {
    localHashIntegrity = "MISSING";
  }

  if (localHashIntegrity !== "VALID") {
    findings.push({
      code: "LOCAL_EVENT_HASH_NOT_VALID",
      severity: "HIGH",
      description: "The local event hash could not be independently accepted.",
      relatedEventId: event.eventId,
      expected: "Canonical payload matching the indexed event and recorded hash",
      observed: localHashIntegrity,
      limitations: "Blockchain verification does not repair or supersede local hash integrity.",
    });
  }

  if (!event.cardanoTransactionRef) {
    findings.push({
      code: "MISSING_TRANSACTION_REFERENCE",
      severity: "LOW",
      description: "No Cardano transaction reference is recorded for this event.",
      relatedEventId: event.eventId,
      expected: "A genuine 64-character transaction hash",
      observed: "Missing",
      limitations: "No live Cardano lookup can be performed.",
    });
    return {
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      recordedTransactionReference: null,
      recordedHash: event.currentEventHash,
      reconstructedHash,
      localHashIntegrity,
      transactionReferenceAvailability: "MISSING",
      transactionLookup: "NOT_ATTEMPTED",
      commitmentComparison: "UNAVAILABLE",
      confirmationStatus: "UNAVAILABLE",
      blockReference: null,
      blockHeight: null,
      slot: null,
      confirmations: null,
      expectedCommitment: null,
      observedCommitment: null,
      relevantContractContext: "UNAVAILABLE",
      overallAssessment: localHashIntegrity === "VALID"
        ? "MISSING_TRANSACTION_REFERENCE"
        : "LOCAL_HASH_MISMATCH",
      findings,
      limitations,
    };
  }
  if (!/^[a-f0-9]{64}$/i.test(event.cardanoTransactionRef)) {
    findings.push({
      code: "INVALID_TRANSACTION_REFERENCE",
      severity: "HIGH",
      description: "The recorded transaction reference is not a 64-character hexadecimal hash.",
      relatedEventId: event.eventId,
      expected: "64 hexadecimal characters",
      observed: event.cardanoTransactionRef,
      limitations: "No provider lookup was attempted.",
    });
    return {
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      recordedTransactionReference: event.cardanoTransactionRef,
      recordedHash: event.currentEventHash,
      reconstructedHash,
      localHashIntegrity,
      transactionReferenceAvailability: "INVALID",
      transactionLookup: "NOT_ATTEMPTED",
      commitmentComparison: "UNAVAILABLE",
      confirmationStatus: "UNAVAILABLE",
      blockReference: null,
      blockHeight: null,
      slot: null,
      confirmations: null,
      expectedCommitment: null,
      observedCommitment: null,
      relevantContractContext: "UNAVAILABLE",
      overallAssessment: "INVALID_TRANSACTION_REFERENCE",
      findings,
      limitations,
    };
  }

  if (provider.connectivity === "NOT_CONFIGURED") {
    findings.push({
      code: "PROVIDER_NOT_CONFIGURED",
      severity: "LOW",
      description: "No approved Cardano provider is configured.",
      relatedEventId: event.eventId,
      expected: "Server-side Cardano provider credentials and approved endpoint",
      observed: "Not configured",
      limitations: "No live transaction lookup was attempted.",
    });
    return {
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      recordedTransactionReference: event.cardanoTransactionRef,
      recordedHash: event.currentEventHash,
      reconstructedHash,
      localHashIntegrity,
      transactionReferenceAvailability: "AVAILABLE",
      transactionLookup: "NOT_CONFIGURED",
      commitmentComparison: "UNAVAILABLE",
      confirmationStatus: "UNAVAILABLE",
      blockReference: null,
      blockHeight: null,
      slot: null,
      confirmations: null,
      expectedCommitment: null,
      observedCommitment: null,
      relevantContractContext: "UNAVAILABLE",
      overallAssessment: "PROVIDER_NOT_CONFIGURED",
      findings,
      limitations,
    };
  }

  const lookup = await provider.lookupTransaction(event.cardanoTransactionRef);
  if (lookup.state === "NOT_FOUND") {
    return {
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      recordedTransactionReference: event.cardanoTransactionRef,
      recordedHash: event.currentEventHash,
      reconstructedHash,
      localHashIntegrity,
      transactionReferenceAvailability: "AVAILABLE",
      transactionLookup: "NOT_FOUND",
      commitmentComparison: "UNAVAILABLE",
      confirmationStatus: "UNAVAILABLE",
      blockReference: null,
      blockHeight: null,
      slot: null,
      confirmations: null,
      expectedCommitment: null,
      observedCommitment: null,
      relevantContractContext: "UNAVAILABLE",
      overallAssessment: "TRANSACTION_NOT_FOUND",
      findings: [{
        code: "TRANSACTION_NOT_FOUND",
        severity: "MEDIUM",
        description: lookup.reason,
        relatedEventId: event.eventId,
        expected: "Transaction in the configured Preprod provider",
        observed: "Not found",
        limitations: "Commitment verification remains unavailable.",
      }],
      limitations,
    };
  }
  if (lookup.state === "PROVIDER_ERROR") {
    return {
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      recordedTransactionReference: event.cardanoTransactionRef,
      recordedHash: event.currentEventHash,
      reconstructedHash,
      localHashIntegrity,
      transactionReferenceAvailability: "AVAILABLE",
      transactionLookup: "PROVIDER_UNAVAILABLE",
      commitmentComparison: "UNAVAILABLE",
      confirmationStatus: "UNAVAILABLE",
      blockReference: null,
      blockHeight: null,
      slot: null,
      confirmations: null,
      expectedCommitment: null,
      observedCommitment: null,
      relevantContractContext: "UNAVAILABLE",
      overallAssessment: "PROVIDER_UNAVAILABLE",
      findings: [{
        code: "PROVIDER_UNAVAILABLE",
        severity: "LOW",
        description: lookup.reason,
        relatedEventId: event.eventId,
        expected: "Successful provider lookup",
        observed: lookup.connectivity,
        limitations: "This provider failure is not evidence of a commitment mismatch.",
      }],
      limitations,
    };
  }

  return {
    eventId: event.eventId,
    evidenceId: event.evidenceId,
    institutionId: event.institutionId,
    eventType: event.eventType,
    recordedTransactionReference: event.cardanoTransactionRef,
    recordedHash: event.currentEventHash,
    reconstructedHash,
    localHashIntegrity,
    transactionReferenceAvailability: "AVAILABLE",
    transactionLookup: "FOUND",
    commitmentComparison: "UNAVAILABLE",
    confirmationStatus: lookup.transaction?.confirmations === null ||
      lookup.transaction?.confirmations === undefined
      ? "UNAVAILABLE"
      : lookup.transaction.confirmations > 0
        ? "CONFIRMED"
        : "PENDING",
    blockReference: lookup.transaction?.block ?? null,
    blockHeight: lookup.transaction?.blockHeight ?? null,
    slot: lookup.transaction?.slot ?? null,
    confirmations: lookup.transaction?.confirmations ?? null,
    expectedCommitment: null,
    observedCommitment: null,
    relevantContractContext: "UNAVAILABLE",
    overallAssessment: "UNABLE_TO_VERIFY",
    findings: [{
      code: "COMMITMENT_PROTOCOL_NOT_FINALIZED",
      severity: "LOW",
      description: "Transaction inclusion was retrieved, but no approved commitment protocol or contract context is configured.",
      relatedEventId: event.eventId,
      expected: "Approved EviTrace commitment location and encoding",
      observed: "Transaction found without commitment verification",
      limitations: "Transaction existence or inclusion is not commitment verification.",
    }],
    limitations,
  };
}
