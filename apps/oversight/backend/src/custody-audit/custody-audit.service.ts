import { prisma } from "../config/database.js";
import type {
  AuditClassification,
  AuditFinding,
  DimensionResult,
  FindingCategory,
  FindingSeverity,
} from "./audit.types.js";
import { verifyEventHash } from "./hash-verifier.js";
import { verifyEventSignature } from "../signatures/signature-verifier.js";
import { verifyBlockchainEvent } from "../blockchain/blockchain-verifier.js";
import type { CustodyAuditEvent, CustodyAuditResult } from "./custody-audit.types.js";

interface AuditFindingInput {
  code: string;
  category: FindingCategory;
  severity: FindingSeverity;
  classification: AuditClassification;
  description?: string;
  relatedEventId?: string;
  relatedTransferId?: string;
  expected?: string | null;
  observed?: string | null;
  explanation: string;
  limitations: string;
}

function finding(input: AuditFindingInput): AuditFinding {
  return {
    ...input,
    description: input.description ?? input.code.replaceAll("_", " ").toLowerCase(),
    expected: input.expected ?? undefined,
    observed: input.observed ?? undefined,
  };
}

function emptyDimension(classification: AuditClassification = "CONSISTENT"): DimensionResult {
  return {
    classification,
    passedChecks: 0,
    failedChecks: 0,
    incompleteChecks: 0,
    unavailableChecks: 0,
    findings: [],
  };
}

export async function runCustodyAudit(evidenceId: string): Promise<CustodyAuditResult | null> {
  const evidence = await prisma.evidenceIndex.findUnique({
    where: { evidenceId },
    select: {
      evidenceId: true,
      caseId: true,
      evidenceType: true,
      registeringInstitutionId: true,
      registeringInstitution: { select: { id: true, name: true } },
      currentCustodianId: true,
      currentCustodian: { select: { id: true, name: true } },
      workflowStatus: true,
      provenance: true,
      isDemo: true,
    },
  });
  if (!evidence) return null;

  const [events, transfers] = await Promise.all([
    prisma.eventIndex.findMany({
      where: { evidenceId },
      select: {
        eventId: true,
        evidenceId: true,
        eventType: true,
        institutionId: true,
        institution: { select: { name: true } },
        actorRef: true,
        timestamp: true,
        sequenceNumber: true,
        previousEventHash: true,
        currentEventHash: true,
        digitalSignature: true,
        signingKeyId: true,
        signingKey: {
          select: {
            id: true,
            institutionId: true,
            publicKey: true,
            algorithm: true,
            validFrom: true,
            validUntil: true,
            status: true,
          },
        },
        canonicalPayload: true,
        cardanoTransactionRef: true,
        sourceInstitutionId: true,
        isDemo: true,
      },
      orderBy: [{ timestamp: "asc" }, { sequenceNumber: "asc" }, { eventId: "asc" }],
    }),
    prisma.transferIndex.findMany({
      where: { evidenceId },
      select: {
        transferId: true,
        sendingInstitutionId: true,
        receivingInstitutionId: true,
        initiationTimestamp: true,
        acknowledgementTimestamp: true,
        transferStatus: true,
        initiationEventRef: true,
        receiptEventRef: true,
        isDemo: true,
      },
    }),
  ]);

  const sequenceDimension = emptyDimension();
  const workflowDimension = emptyDimension();
  const eventHashDimension = emptyDimension();
  const chainDimension = emptyDimension();
  const custodyDimension = emptyDimension();
  const signatureDimension = emptyDimension("UNABLE_TO_VERIFY");
  const blockchainDimension = emptyDimension("UNABLE_TO_VERIFY");


  if (events.length === 0) {
    sequenceDimension.incompleteChecks += 1;
    sequenceDimension.findings.push(finding({
      code: "NO_RECORDED_EVENTS",
      category: "EVENT_SEQUENCE",
      severity: "HIGH",
      classification: "INCOMPLETE",
      description: "No event history is recorded for the evidence item.",
      observed: "0 events",
      expected: "At least one evidence registration event",
      explanation: "An empty event history cannot establish a custody sequence.",
      limitations: "Missing source events may indicate incomplete ingestion.",
    }));
  }

  const registrationEvents = events.filter((event) => event.eventType === "EVIDENCE_REGISTRATION");
  if (registrationEvents.length === 0) {
    workflowDimension.incompleteChecks += 1;
    workflowDimension.findings.push(finding({
      code: "MISSING_REGISTRATION",
      category: "CUSTODY_WORKFLOW",
      severity: "CRITICAL",
      classification: "INCOMPLETE",
      description: "No evidence registration event was recorded.",
      expected: "A valid evidence registration event",
      observed: "No registration event",
      explanation: "The workflow cannot establish an original custodian without registration.",
      limitations: "This does not establish whether an unrecorded institutional event exists.",
    }));
  } else {
    workflowDimension.passedChecks += 1;
    if (registrationEvents.length > 1) {
      workflowDimension.failedChecks += 1;
      workflowDimension.findings.push(finding({
        code: "DUPLICATE_REGISTRATION",
        category: "CUSTODY_WORKFLOW",
        severity: "HIGH",
        classification: "INCONSISTENT",
        description: "Multiple evidence registration events were recorded.",
        relatedEventId: registrationEvents.slice(1).map((event) => event.eventId).join(", "),
        expected: "One evidence registration",
        observed: `${registrationEvents.length} registration events`,
        explanation: "Duplicate registration events introduce workflow ambiguity.",
        limitations: "Source records are retained without being silently discarded.",
      }));
    }

    const earliestRegistration = [...registrationEvents].sort(
      (left, right) => left.timestamp.getTime() - right.timestamp.getTime(),
    )[0];
    if (earliestRegistration.institutionId !== evidence.registeringInstitutionId) {
      workflowDimension.failedChecks += 1;
      workflowDimension.findings.push(finding({
        code: "REGISTRATION_INSTITUTION_MISMATCH",
        category: "CUSTODY_WORKFLOW",
        severity: "HIGH",
        classification: "INCONSISTENT",
        relatedEventId: earliestRegistration.eventId,
        description: "The registering institution differs from the evidence profile.",
        expected: evidence.registeringInstitutionId,
        observed: earliestRegistration.institutionId,
        explanation: "The registration event and evidence profile identify different registering institutions.",
        limitations: "This is a source-record discrepancy, not proof of misconduct.",
      }));
    }

    for (const event of events) {
      if (event.timestamp < earliestRegistration.timestamp) {
        sequenceDimension.failedChecks += 1;
        sequenceDimension.findings.push(finding({
          code: "EVENT_PRECEDES_REGISTRATION",
          category: "EVENT_SEQUENCE",
          severity: "HIGH",
          classification: "INCONSISTENT",
          relatedEventId: event.eventId,
          expected: "Event timestamp at or after registration",
          observed: event.timestamp.toISOString(),
          explanation: "The event timestamp precedes the earliest registration event.",
          limitations: "Timestamp clocks and source synchronization remain unverified.",
        }));
      }
    }
  }

  const sequenceNumbers = events.map((event) => event.sequenceNumber).sort((left, right) => left - right);
  const uniqueSequenceNumbers = new Set(sequenceNumbers);
  if (sequenceNumbers.length > 0) {
    if (sequenceNumbers[0] !== 1) {
      sequenceDimension.failedChecks += 1;
      sequenceDimension.findings.push(finding({
        code: "UNEXPECTED_START_SEQUENCE",
        category: "EVENT_SEQUENCE",
        severity: "MEDIUM",
        classification: "INCONSISTENT",
        expected: "Sequence starts at 1",
        observed: String(sequenceNumbers[0]),
        explanation: "The recorded sequence does not start at the expected first position.",
        limitations: "Source sequence conventions remain provisional.",
      }));
    }
    for (let index = 1; index < sequenceNumbers.length; index += 1) {
      if (sequenceNumbers[index] === sequenceNumbers[index - 1]) {
        sequenceDimension.failedChecks += 1;
        sequenceDimension.findings.push(finding({
          code: "DUPLICATE_SEQUENCE_NUMBER",
          category: "EVENT_SEQUENCE",
          severity: "HIGH",
          classification: "INCONSISTENT",
          expected: "Unique sequence numbers",
          observed: String(sequenceNumbers[index]),
          explanation: "More than one event uses the same sequence number.",
          limitations: "Ambiguous source ordering is retained.",
        }));
      } else if (sequenceNumbers[index] > sequenceNumbers[index - 1] + 1) {
        sequenceDimension.failedChecks += 1;
        sequenceDimension.findings.push(finding({
          code: "SEQUENCE_GAP",
          category: "EVENT_SEQUENCE",
          severity: "MEDIUM",
          classification: "INCONSISTENT",
          expected: `Sequence ${sequenceNumbers[index - 1] + 1}`,
          observed: String(sequenceNumbers[index]),
          explanation: "One or more sequence positions are missing.",
          limitations: "Missing source events remain possible.",
        }));
      }
    }
    sequenceDimension.passedChecks += uniqueSequenceNumbers.size === sequenceNumbers.length ? 1 : 0;
  }

  for (let index = 1; index < events.length; index += 1) {
    if (events[index].timestamp.getTime() < events[index - 1].timestamp.getTime()) {
      sequenceDimension.failedChecks += 1;
      sequenceDimension.findings.push(finding({
        code: "TIMESTAMP_ORDER_AMBIGUITY",
        category: "EVENT_SEQUENCE",
        severity: "MEDIUM",
        classification: "INCONSISTENT",
        relatedEventId: events[index].eventId,
        expected: "Non-decreasing timestamp order",
        observed: `${events[index - 1].timestamp.toISOString()} then ${events[index].timestamp.toISOString()}`,
        explanation: "The deterministic timestamp order contains a decrease.",
        limitations: "Institution clocks may not be synchronized.",
      }));
    }
  }
  if (sequenceDimension.failedChecks === 0 && sequenceDimension.incompleteChecks === 0) {
    sequenceDimension.passedChecks += 1;
  }

  let inferredCustodianId: string | null = null;
  let inferredStatus: "ESTABLISHED" | "PENDING" | "UNKNOWN" = "UNKNOWN";

  const firstRegistration = [...events]
    .filter((event) => event.eventType === "EVIDENCE_REGISTRATION")
    .sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime())[0];
  if (firstRegistration) {
    inferredCustodianId = firstRegistration.institutionId;
    inferredStatus = "ESTABLISHED";
  }

  const transferByInitiation = new Map<string, typeof transfers[number]>();
  for (const transfer of transfers) {
    if (transfer.initiationEventRef) transferByInitiation.set(transfer.initiationEventRef, transfer);
  }

  for (const event of events) {
    const hashResult = verifyEventHash({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      eventType: event.eventType,
      institutionId: event.institutionId,
      sourceInstitutionId: event.sourceInstitutionId,
      actorRef: event.actorRef,
      timestamp: event.timestamp,
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      canonicalPayload: event.canonicalPayload,
      signingKeyId: event.signingKeyId,
      digitalSignature: event.digitalSignature,
      cardanoTransactionRef: event.cardanoTransactionRef,
    });
    if (hashResult.result === "VALID") {
      eventHashDimension.passedChecks += 1;
    } else {
      eventHashDimension.failedChecks += 1;
      eventHashDimension.findings.push(finding({
        code: `EVENT_HASH_${hashResult.result}`,
        category: "EVENT_HASH",
        severity: "HIGH",
        classification: "INCONSISTENT",
        relatedEventId: event.eventId,
        expected: "Canonical payload reconstructing to the recorded SHA-256 hash",
        observed: hashResult.recordedHash ?? "Missing",
        explanation: hashResult.explanation,
        limitations: "This check does not establish blockchain anchoring or signature validity.",
      }));
    }

    const signatureResult = verifyEventSignature({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      timestamp: event.timestamp,
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      canonicalPayload: event.canonicalPayload,
      signingKeyId: event.signingKeyId,
      digitalSignature: event.digitalSignature,
      key: event.signingKey,
    });
    if (signatureResult.signatureState === "VALID") {
      signatureDimension.passedChecks += 1;
    } else if (["UNKNOWN_KEY", "MISSING_SIGNATURE", "UNSUPPORTED_ALGORITHM", "MALFORMED_PUBLIC_KEY", "MALFORMED_SIGNATURE", "UNABLE_TO_VERIFY"].includes(signatureResult.signatureState)) {
      signatureDimension.unavailableChecks += 1;
    } else {
      signatureDimension.failedChecks += 1;
    }
    for (const item of signatureResult.findings) {
      signatureDimension.findings.push(finding({
        code: item.code,
        category: "SIGNATURE_VERIFICATION",
        severity: item.code === "ED25519_SIGNATURE_INVALID" ? "HIGH" : "MEDIUM",
        classification: item.code === "ED25519_SIGNATURE_INVALID" ? "INCONSISTENT" : "UNABLE_TO_VERIFY",
        relatedEventId: event.eventId,
        expected: "Valid Ed25519 signature against the reconstructed event hash",
        observed: signatureResult.signatureState,
        explanation: item.description,
        limitations: "Cryptographic validity does not establish factual truth or physical custody.",
      }));
    }

    const blockchainResult = await verifyBlockchainEvent({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      eventType: event.eventType,
      timestamp: event.timestamp,
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      canonicalPayload: event.canonicalPayload,
      cardanoTransactionRef: event.cardanoTransactionRef,
      isDemo: event.isDemo,
    });
    if (blockchainResult.overallAssessment === "VERIFIED") {
      blockchainDimension.passedChecks += 1;
    } else if (["COMMITMENT_MISMATCH", "CONTRACT_CONTEXT_MISMATCH", "NETWORK_MISMATCH", "LOCAL_HASH_MISMATCH"].includes(blockchainResult.overallAssessment)) {
      blockchainDimension.failedChecks += 1;
    } else if (blockchainResult.overallAssessment === "CONFIRMATION_PENDING") {
      blockchainDimension.incompleteChecks += 1;
    } else {
      blockchainDimension.unavailableChecks += 1;
    }
    for (const item of blockchainResult.findings) {
      blockchainDimension.findings.push(finding({
        code: item.code,
        category: "BLOCKCHAIN_VERIFICATION",
        severity: item.severity,
        classification: ["COMMITMENT_MISMATCH", "CONTRACT_CONTEXT_MISMATCH", "NETWORK_MISMATCH", "LOCAL_HASH_MISMATCH"].includes(blockchainResult.overallAssessment)
          ? "INCONSISTENT"
          : "UNABLE_TO_VERIFY",
        relatedEventId: event.eventId,
        expected: item.expected,
        observed: item.observed,
        explanation: item.description,
        limitations: item.limitations,
      }));
    }

    if (event.eventType === "TRANSFER_INITIATION") {
      const transfer = transferByInitiation.get(event.eventId);
      if (!transfer) {
        workflowDimension.incompleteChecks += 1;
        workflowDimension.findings.push(finding({
          code: "TRANSFER_INITIATION_WITHOUT_REFERENCE",
          category: "CUSTODY_WORKFLOW",
          severity: "MEDIUM",
          classification: "INCOMPLETE",
          relatedEventId: event.eventId,
          expected: "An identifiable transfer record referenced by this event",
          observed: "No matching transfer record",
          explanation: "The initiation event could not be correlated to a transfer record.",
          limitations: "Ambiguous transfer references are not guessed.",
        }));
      } else {
        workflowDimension.passedChecks += 1;
        if (transfer.sendingInstitutionId !== event.institutionId) {
          workflowDimension.failedChecks += 1;
          workflowDimension.findings.push(finding({
            code: "TRANSFER_SENDER_MISMATCH",
            category: "CUSTODY_WORKFLOW",
            severity: "HIGH",
            classification: "INCONSISTENT",
            relatedEventId: event.eventId,
            relatedTransferId: transfer.transferId,
            expected: transfer.sendingInstitutionId,
            observed: event.institutionId,
            explanation: "The transfer sender differs from the initiation event institution.",
            limitations: "The source record is contradictory.",
          }));
        }
        if (inferredCustodianId && inferredCustodianId !== transfer.sendingInstitutionId) {
          workflowDimension.failedChecks += 1;
          workflowDimension.findings.push(finding({
            code: "TRANSFER_FROM_UNESTABLISHED_CUSTODY",
            category: "CUSTODY_WORKFLOW",
            severity: "MEDIUM",
            classification: "INCONSISTENT",
            relatedEventId: event.eventId,
            relatedTransferId: transfer.transferId,
            expected: inferredCustodianId,
            observed: transfer.sendingInstitutionId,
            explanation: "The sender is not the currently inferred custodian before this initiation.",
            limitations: "This is source-record inconsistency, not proof of physical handling.",
          }));
        }
        if (transfer.receiptEventRef === null || transfer.acknowledgementTimestamp === null) {
          workflowDimension.incompleteChecks += 1;
          workflowDimension.findings.push(finding({
            code: "MISSING_RECEIPT_ACKNOWLEDGEMENT",
            category: "CUSTODY_WORKFLOW",
            severity: "MEDIUM",
            classification: "INCOMPLETE",
            relatedEventId: event.eventId,
            relatedTransferId: transfer.transferId,
            expected: "Receipt acknowledgement after initiation",
            observed: "No matching receipt acknowledgement",
            explanation: "Transfer initiation is recorded but receipt is not established.",
            limitations: "This finding does not establish misconduct.",
          }));
          inferredStatus = "PENDING";
        }
      }
    }

    if (event.eventType === "RECEIPT_ACKNOWLEDGEMENT") {
      const transfer = transfers.find((item) =>
        item.receiptEventRef === event.eventId,
      );
      if (!transfer) {
        workflowDimension.failedChecks += 1;
        workflowDimension.findings.push(finding({
          code: "RECEIPT_WITHOUT_MATCHING_TRANSFER",
          category: "CUSTODY_WORKFLOW",
          severity: "HIGH",
          classification: "INCONSISTENT",
          relatedEventId: event.eventId,
          expected: "Existing transfer with this receipt event reference",
          observed: "No matching transfer",
          explanation: "An acknowledgement has no matching transfer record.",
          limitations: "Ambiguous receipts are retained.",
        }));
      } else {
        workflowDimension.passedChecks += 1;
        if (transfer.receivingInstitutionId !== event.institutionId) {
          workflowDimension.failedChecks += 1;
          workflowDimension.findings.push(finding({
            code: "INCORRECT_RECEIVING_INSTITUTION",
            category: "CUSTODY_WORKFLOW",
            severity: "HIGH",
            classification: "INCONSISTENT",
            relatedEventId: event.eventId,
            relatedTransferId: transfer.transferId,
            expected: transfer.receivingInstitutionId,
            observed: event.institutionId,
            explanation: "The acknowledgement institution differs from the transfer receiver.",
            limitations: "This is a source-record discrepancy.",
          }));
        } else {
          const initiation = transfer.initiationEventRef
            ? events.find((item) => item.eventId === transfer.initiationEventRef)
            : undefined;
          if (!initiation || event.timestamp < initiation.timestamp) {
            workflowDimension.failedChecks += 1;
            workflowDimension.findings.push(finding({
              code: "RECEIPT_BEFORE_INITIATION",
              category: "CUSTODY_WORKFLOW",
              severity: "HIGH",
              classification: "INCONSISTENT",
              relatedEventId: event.eventId,
              relatedTransferId: transfer.transferId,
              expected: "Receipt after transfer initiation",
              observed: "Missing initiation or backwards timestamp",
              explanation: "The acknowledgement cannot follow a valid earlier initiation.",
              limitations: "Institution timestamp clocks remain unverified.",
            }));
          } else {
            workflowDimension.passedChecks += 1;
            inferredCustodianId = transfer.receivingInstitutionId;
            inferredStatus = "ESTABLISHED";
          }
        }
      }
    }
  }

  const gadReceiptEvents = events.filter((event) =>
    event.eventType === "RECEIPT_ACKNOWLEDGEMENT" && event.institutionId === "GAD",
  );
  for (const event of events) {
    if (event.eventType === "EXAMINATION_START") {
      const receipt = gadReceiptEvents.find((item) => item.timestamp <= event.timestamp);
      if (!receipt) {
        workflowDimension.failedChecks += 1;
        workflowDimension.findings.push(finding({
          code: "EXAMINATION_BEFORE_GAD_RECEIPT",
          category: "CUSTODY_WORKFLOW",
          severity: "HIGH",
          classification: "INCONSISTENT",
          relatedEventId: event.eventId,
          expected: "GAD receipt before examination start",
          observed: "No earlier GAD receipt",
          explanation: "Examination starts before a corresponding GAD receipt is recorded.",
          limitations: "This uses the recorded GAD institution and timestamps only.",
        }));
      } else {
        workflowDimension.passedChecks += 1;
      }
    }
  }

  const reportEvents = events.filter((event) => event.eventType === "REPORT_ISSUANCE");
  for (const report of reportEvents) {
    const hasStart = events.some((event) =>
      event.eventType === "EXAMINATION_START" && event.timestamp <= report.timestamp,
    );
    const hasCompletion = events.some((event) =>
      event.eventType === "EXAMINATION_COMPLETION" && event.timestamp <= report.timestamp,
    );
    if (!hasStart || !hasCompletion) {
      workflowDimension.failedChecks += 1;
      workflowDimension.findings.push(finding({
        code: "REPORT_WITHOUT_REQUIRED_EXAMINATION",
        category: "CUSTODY_WORKFLOW",
        severity: "HIGH",
        classification: "INCONSISTENT",
        relatedEventId: report.eventId,
        expected: "Examination start and completion before report issuance",
        observed: `start=${hasStart}; completion=${hasCompletion}`,
        explanation: "The report event is not supported by required earlier examination events.",
        limitations: "It does not independently validate report content.",
      }));
    } else {
      workflowDimension.passedChecks += 1;
    }
  }

  let previousHash: string | null = null;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (index === 0) {
      if (event.previousEventHash === null) {
        chainDimension.passedChecks += 1;
      } else {
        chainDimension.failedChecks += 1;
        chainDimension.findings.push(finding({
          code: "INITIAL_EVENT_HAS_PREVIOUS_HASH",
          category: "HASH_CHAIN",
          severity: "HIGH",
          classification: "INCONSISTENT",
          relatedEventId: event.eventId,
          expected: "Initial previous event hash: null",
          observed: event.previousEventHash,
          explanation: "The initial event unexpectedly references a previous hash.",
          limitations: "This is a local chain convention check.",
        }));
      }
      previousHash = event.currentEventHash;
      continue;
    }
    if (event.previousEventHash === null) {
      chainDimension.failedChecks += 1;
      chainDimension.findings.push(finding({
        code: "MISSING_PREVIOUS_HASH_LINK",
        category: "HASH_CHAIN",
        severity: "HIGH",
        classification: "INCONSISTENT",
        relatedEventId: event.eventId,
        expected: previousHash,
        observed: "Missing",
        explanation: "A subsequent event does not record the preceding event hash.",
        limitations: "The source chain link is broken.",
      }));
    } else if (event.previousEventHash !== previousHash) {
      chainDimension.failedChecks += 1;
      chainDimension.findings.push(finding({
        code: "BROKEN_PREVIOUS_HASH_LINK",
        category: "HASH_CHAIN",
        severity: "HIGH",
        classification: "INCONSISTENT",
        relatedEventId: event.eventId,
        expected: previousHash ?? "No previous hash",
        observed: event.previousEventHash,
        explanation: "The previous-hash link differs from the preceding recorded current hash.",
        limitations: "This is local hash-chain verification.",
      }));
    } else {
      chainDimension.passedChecks += 1;
    }
    previousHash = event.currentEventHash;
  }
  if (events.length > 0 && chainDimension.failedChecks === 0) {
    chainDimension.passedChecks += 1;
  }

  if (evidence.currentCustodianId) {
    if (inferredStatus === "ESTABLISHED" && evidence.currentCustodianId !== inferredCustodianId) {
      custodyDimension.failedChecks += 1;
      custodyDimension.findings.push(finding({
        code: "RECORDED_INFERRED_CUSTODY_MISMATCH",
        category: "CUSTODY_INTERPRETATION",
        severity: "HIGH",
        classification: "INCONSISTENT",
        expected: inferredCustodianId ?? "Unknown",
        observed: evidence.currentCustodianId,
        explanation: "The source-recorded current custodian differs from the custodian inferred from registration and receipts.",
        limitations: "Both values remain source context and do not establish physical possession.",
      }));
    } else if (inferredStatus === "PENDING") {
      custodyDimension.incompleteChecks += 1;
      custodyDimension.findings.push(finding({
        code: "CUSTODY_PENDING_RECEIPT",
        category: "CUSTODY_INTERPRETATION",
        severity: "MEDIUM",
        classification: "INCOMPLETE",
        expected: "Established receipt acknowledgement",
        observed: evidence.currentCustodianId,
        explanation: "Custody remains pending because receipt has not been established.",
        limitations: "No physical-possession conclusion is made.",
      }));
    } else if (inferredStatus === "ESTABLISHED" && evidence.currentCustodianId === inferredCustodianId) {
      custodyDimension.passedChecks += 1;
    } else {
      custodyDimension.incompleteChecks += 1;
    }
  } else {
    custodyDimension.incompleteChecks += 1;
  }

  if (signatureDimension.failedChecks === 0 &&
      signatureDimension.incompleteChecks === 0 &&
      signatureDimension.unavailableChecks === 0 &&
      signatureDimension.passedChecks > 0) {
    signatureDimension.classification = "CONSISTENT";
  }

  const dimensions = [
    sequenceDimension,
    workflowDimension,
    eventHashDimension,
    chainDimension,
    custodyDimension,
    signatureDimension,
    blockchainDimension,
  ];

  function classifyDimension(dimension: DimensionResult): void {
    if (dimension.failedChecks > 0) dimension.classification = "INCONSISTENT";
    else if (dimension.incompleteChecks > 0) dimension.classification = "INCOMPLETE";
    else if (dimension.unavailableChecks > 0) dimension.classification = "UNABLE_TO_VERIFY";
  }
  dimensions.forEach(classifyDimension);

  const totalChecks = dimensions.reduce(
    (sum, dimension) =>
      sum +
      dimension.passedChecks +
      dimension.failedChecks +
      dimension.incompleteChecks +
      dimension.unavailableChecks,
    0,
  );
  const passedChecks = dimensions.reduce((sum, dimension) => sum + dimension.passedChecks, 0);
  const failedChecks = dimensions.reduce((sum, dimension) => sum + dimension.failedChecks, 0);
  const incompleteChecks = dimensions.reduce((sum, dimension) => sum + dimension.incompleteChecks, 0);
  const unavailableChecks = dimensions.reduce((sum, dimension) => sum + dimension.unavailableChecks, 0);

  let overallClassification: AuditClassification = "CONSISTENT";
  if (failedChecks > 0) overallClassification = "INCONSISTENT";
  else if (incompleteChecks > 0 || unavailableChecks > 0) overallClassification = "INCOMPLETE";

  const allFindings = [
    ...sequenceDimension.findings,
    ...workflowDimension.findings,
    ...eventHashDimension.findings,
    ...chainDimension.findings,
    ...custodyDimension.findings,
    ...signatureDimension.findings,
    ...blockchainDimension.findings,
  ];

  const timeline: CustodyAuditEvent[] = events.map((event) => {
    const hashResult = verifyEventHash({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      eventType: event.eventType,
      institutionId: event.institutionId,
      sourceInstitutionId: event.sourceInstitutionId,
      actorRef: event.actorRef,
      timestamp: event.timestamp,
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      canonicalPayload: event.canonicalPayload,
      signingKeyId: event.signingKeyId,
      digitalSignature: event.digitalSignature,
      cardanoTransactionRef: event.cardanoTransactionRef,
    });

    let previousLinkResult: "VALID" | "MISSING" | "MISMATCH" | "NOT_APPLICABLE" = "NOT_APPLICABLE";
    const index = events.findIndex((candidate) => candidate.eventId === event.eventId);
    if (index === 0) {
      previousLinkResult = event.previousEventHash === null ? "VALID" : "MISMATCH";
    } else {
      const previous = events[index - 1];
      if (!event.previousEventHash) previousLinkResult = "MISSING";
      else if (event.previousEventHash === previous.currentEventHash) previousLinkResult = "VALID";
      else previousLinkResult = "MISMATCH";
    }

    const relatedFindings = allFindings.filter((item) => item.relatedEventId?.includes(event.eventId));
    return {
      eventId: event.eventId,
      eventType: event.eventType,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      institutionName: event.institution.name,
      timestamp: event.timestamp.toISOString(),
      sequenceNumber: event.sequenceNumber,
      previousEventHash: event.previousEventHash,
      currentEventHash: event.currentEventHash,
      signatureReferencePresent: event.digitalSignature.length > 0,
      signingKeyId: event.signingKeyId,
      cardanoTransactionReference: event.cardanoTransactionRef,
      hashResult: hashResult.result,
      previousLinkResult,
      findings: relatedFindings,
      isDemo: event.isDemo,
    };
  });

  const recordedCustodian = evidence.currentCustodianId && evidence.currentCustodian
    ? { institutionId: evidence.currentCustodianId, institutionName: evidence.currentCustodian.name }
    : null;

  const inferredInstitution = inferredCustodianId
    ? await prisma.institution.findUnique({
        where: { id: inferredCustodianId },
        select: { name: true },
      })
    : null;
  const inferredName = inferredInstitution?.name ?? null;

  return {
    evidenceId,
    caseId: evidence.caseId,
    evidenceType: evidence.evidenceType,
    recordedCurrentCustodian: recordedCustodian,
    inferredCustodyState: {
      institutionId: inferredCustodianId,
      institutionName: inferredName,
      status: inferredStatus,
    },
    overallClassification,
    auditGenerationTimestamp: new Date().toISOString(),
    dataProvenance: "oversight_database",
    isDemo: evidence.isDemo,
    totalEventsInspected: events.length,
    totalChecks,
    passedChecks,
    failedChecks,
    incompleteChecks,
    unavailableChecks,
    dimensions: {
      eventSequence: sequenceDimension,
      custodyWorkflow: workflowDimension,
      eventHashIntegrity: eventHashDimension,
      hashChainIntegrity: chainDimension,
      custodyInterpretation: custodyDimension,
      signatureVerificationCoverage: signatureDimension,
      blockchainVerificationCoverage: blockchainDimension,
    },
    findings: allFindings,
    timeline,
    limitations: [
      "Local consistency checks do not establish institutional authenticity.",
      "Digital signature verification is not performed.",
      "Cardano commitment and blockchain confirmation are not performed.",
      "Inferred custody is source-recorded context, not proof of physical possession.",
    ],
  };
}
