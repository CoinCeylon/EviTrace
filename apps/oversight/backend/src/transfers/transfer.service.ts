import { prisma } from "../config/database.js";
import { runCustodyAudit } from "../custody-audit/custody-audit.service.js";
import {
  assessTransfer,
  configuredTimeoutHours,
  type PendingStatus,
  type TransferFixture,
} from "./transfer-assessment.js";

export interface TransferListQuery {
  transferId?: string;
  evidenceId?: string;
  sendingInstitution?: string;
  receivingInstitution?: string;
  transferStatus?: string;
  dateFrom?: Date;
  dateTo?: Date;
  acknowledgement?: "RECEIVED" | "MISSING";
  page: number;
  pageSize: number;
}

function whereForQuery(query: TransferListQuery) {
  return {
    ...(query.transferId ? { transferId: { contains: query.transferId, mode: "insensitive" as const } } : {}),
    ...(query.evidenceId ? { evidenceId: { contains: query.evidenceId, mode: "insensitive" as const } } : {}),
    ...(query.sendingInstitution ? { sendingInstitutionId: query.sendingInstitution } : {}),
    ...(query.receivingInstitution ? { receivingInstitutionId: query.receivingInstitution } : {}),
    ...(query.transferStatus ? { transferStatus: query.transferStatus as never } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          initiationTimestamp: {
            ...(query.dateFrom ? { gte: query.dateFrom } : {}),
            ...(query.dateTo ? { lte: query.dateTo } : {}),
          },
        }
      : {}),
    ...(query.acknowledgement === "RECEIVED"
      ? { acknowledgementTimestamp: { not: null } }
      : query.acknowledgement === "MISSING"
        ? { acknowledgementTimestamp: null }
        : {}),
  };
}

export async function getTransferList(query: TransferListQuery) {
  const timeoutHours = configuredTimeoutHours(process.env.TRANSFER_ACK_TIMEOUT_HOURS);
  const referenceTime = new Date();
  const where = whereForQuery(query);
  const [totalItems, transfers] = await Promise.all([
    prisma.transferIndex.count({ where }),
    prisma.transferIndex.findMany({
      where,
      select: {
        transferId: true,
        evidenceId: true,
        sendingInstitutionId: true,
        sendingInstitution: { select: { name: true } },
        receivingInstitutionId: true,
        receivingInstitution: { select: { name: true } },
        initiationTimestamp: true,
        acknowledgementTimestamp: true,
        transferStatus: true,
        initiationEventRef: true,
        receiptEventRef: true,
        isDemo: true,
      },
      orderBy: [{ initiationTimestamp: "desc" }, { transferId: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  const data = transfers.map((transfer) => {
    const pendingStatuses: PendingStatus[] = ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"];
    const isPending = pendingStatuses.includes(transfer.transferStatus as PendingStatus);
    const hasAck = transfer.acknowledgementTimestamp !== null || transfer.receiptEventRef !== null;
    let monitoringState:
      | "ACKNOWLEDGEMENT_RECEIVED"
      | "AWAITING_ACKNOWLEDGEMENT"
      | "OVERDUE_ACKNOWLEDGEMENT"
      | "RECEIVED_AFTER_PERIOD"
      | "NOT_PENDING"
      | "UNABLE_TO_CALCULATE";
    let elapsedAwaitingAcknowledgementMs: number | null = null;
    let elapsedCompletedTransferMs: number | null = null;

    if (hasAck) {
      if (transfer.acknowledgementTimestamp &&
          transfer.acknowledgementTimestamp >= transfer.initiationTimestamp) {
        elapsedCompletedTransferMs =
          transfer.acknowledgementTimestamp.getTime() - transfer.initiationTimestamp.getTime();
        monitoringState = elapsedCompletedTransferMs >
          timeoutHours * 60 * 60 * 1000
          ? "RECEIVED_AFTER_PERIOD"
          : "ACKNOWLEDGEMENT_RECEIVED";
      } else {
        monitoringState = "UNABLE_TO_CALCULATE";
      }
    } else if (!isPending) {
      monitoringState = "NOT_PENDING";
    } else if (Number.isNaN(transfer.initiationTimestamp.getTime())) {
      monitoringState = "UNABLE_TO_CALCULATE";
    } else {
      elapsedAwaitingAcknowledgementMs =
        referenceTime.getTime() - transfer.initiationTimestamp.getTime();
      monitoringState = elapsedAwaitingAcknowledgementMs >
        timeoutHours * 60 * 60 * 1000
        ? "OVERDUE_ACKNOWLEDGEMENT"
        : "AWAITING_ACKNOWLEDGEMENT";
    }

    return {
      transferId: transfer.transferId,
      evidenceId: transfer.evidenceId,
      sendingInstitution: {
        institutionId: transfer.sendingInstitutionId,
        institutionName: transfer.sendingInstitution.name,
      },
      receivingInstitution: {
        institutionId: transfer.receivingInstitutionId,
        institutionName: transfer.receivingInstitution.name,
      },
      initiationTimestamp: transfer.initiationTimestamp.toISOString(),
      acknowledgementTimestamp: transfer.acknowledgementTimestamp?.toISOString() ?? null,
      sourceReportedStatus: transfer.transferStatus,
      initiationEventRef: transfer.initiationEventRef,
      receiptEventRef: transfer.receiptEventRef,
      acknowledgementAvailable: transfer.acknowledgementTimestamp !== null,
      elapsedAwaitingAcknowledgementMs,
      elapsedCompletedTransferMs,
      monitoringState,
      isDemo: transfer.isDemo,
      provenance: "oversight_transfer_index" as const,
    };
  });

  return {
    data,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
    acknowledgementTimeoutHours: timeoutHours,
    scope: "All matching recorded transfer-index rows",
    isSyntheticDataset: transfers.every((item) => item.isDemo) && transfers.length > 0,
    generatedAt: referenceTime.toISOString(),
  };
}

export async function getTransferSummary() {
  const timeoutHours = configuredTimeoutHours(process.env.TRANSFER_ACK_TIMEOUT_HOURS);
  const referenceTime = new Date();
  const [
    total,
    accepted,
    pending,
    rejected,
    failed,
    cancelled,
    awaiting,
  ] = await Promise.all([
    prisma.transferIndex.count(),
    prisma.transferIndex.count({ where: { transferStatus: "ACCEPTED" } }),
    prisma.transferIndex.count({
      where: { transferStatus: { in: ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] } },
    }),
    prisma.transferIndex.count({ where: { transferStatus: "REJECTED" } }),
    prisma.transferIndex.count({ where: { transferStatus: "FAILED" } }),
    prisma.transferIndex.count({ where: { transferStatus: "CANCELLED" } }),
    prisma.transferIndex.count({
      where: {
        transferStatus: { in: ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] },
        acknowledgementTimestamp: null,
        receiptEventRef: null,
      },
    }),
  ]);

  const unacknowledged = await prisma.transferIndex.findMany({
    where: {
      transferStatus: { in: ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"] },
      acknowledgementTimestamp: null,
      receiptEventRef: null,
    },
    select: { initiationTimestamp: true },
  });
  const timeoutMs = timeoutHours * 60 * 60 * 1000;
  const overdue = unacknowledged.filter((transfer) =>
    !Number.isNaN(transfer.initiationTimestamp.getTime()) &&
    referenceTime.getTime() - transfer.initiationTimestamp.getTime() > timeoutMs,
  ).length;

  return {
    total,
    accepted,
    pending,
    rejected,
    failed,
    cancelled,
    awaitingAcknowledgement: awaiting,
    overdueAcknowledgements: overdue,
    acknowledgementTimeoutHours: timeoutHours,
    scope: "All database transfer-index rows",
    statusDefinitions: {
      accepted: "ACCEPTED",
      pending: "INITIATED, SUBMITTED or AWAITING_RECEIPT",
      rejected: "REJECTED",
      failed: "FAILED",
      cancelled: "CANCELLED",
      awaitingAcknowledgement: "Pending status with no receipt event or acknowledgement timestamp",
    },
    limitations: [
      "A transfer status is source-reported.",
      "Overdue detection uses the configured demonstration period only.",
      "No alert or verification result is generated.",
    ],
    generatedAt: referenceTime.toISOString(),
  };
}

export async function getTransferDetail(transferId: string) {
  const transfer = await prisma.transferIndex.findUnique({
    where: { transferId },
    select: {
      transferId: true,
      evidenceId: true,
      sendingInstitutionId: true,
      sendingInstitution: { select: { name: true } },
      receivingInstitutionId: true,
      receivingInstitution: { select: { name: true } },
      initiationTimestamp: true,
      acknowledgementTimestamp: true,
      transferStatus: true,
      initiationEventRef: true,
      receiptEventRef: true,
      sourceReferences: true,
      isDemo: true,
    },
  });
  if (!transfer) return null;

  const [events, alerts, signatureRecords, blockchainRecords, custodyAudit] = await Promise.all([
    prisma.eventIndex.findMany({
      where: {
        evidenceId: transfer.evidenceId,
        OR: [
          { eventId: transfer.initiationEventRef ?? "" },
          { eventId: transfer.receiptEventRef ?? "" },
          { eventType: "TRANSFER_INITIATION" },
          { eventType: "RECEIPT_ACKNOWLEDGEMENT" },
        ],
      },
      select: {
        eventId: true,
        eventType: true,
        evidenceId: true,
        institutionId: true,
        institution: { select: { name: true } },
        timestamp: true,
        sequenceNumber: true,
        digitalSignature: true,
        signingKeyId: true,
        cardanoTransactionRef: true,
        isDemo: true,
      },
      orderBy: [{ timestamp: "asc" }, { sequenceNumber: "asc" }, { eventId: "asc" }],
    }),
    prisma.alert.findMany({
      where: { transferId: transfer.transferId },
      select: {
        alertId: true,
        category: true,
        severity: true,
        status: true,
        detectionTimestamp: true,
      },
      orderBy: { detectionTimestamp: "desc" },
    }),
    prisma.signatureVerification.count({
      where: { eventId: { in: [transfer.initiationEventRef, transfer.receiptEventRef].filter((id): id is string => !!id) } },
    }),
    prisma.blockchainVerification.count({
      where: { eventId: { in: [transfer.initiationEventRef, transfer.receiptEventRef].filter((id): id is string => !!id) } },
    }),
    runCustodyAudit(transfer.evidenceId),
  ]);

  const fixture: TransferFixture = {
    transferId: transfer.transferId,
    evidenceId: transfer.evidenceId,
    sendingInstitutionId: transfer.sendingInstitutionId,
    receivingInstitutionId: transfer.receivingInstitutionId,
    transferStatus: transfer.transferStatus,
    initiationTimestamp: transfer.initiationTimestamp,
    acknowledgementTimestamp: transfer.acknowledgementTimestamp,
    initiationEventRef: transfer.initiationEventRef,
    receiptEventRef: transfer.receiptEventRef,
    events: events.map((event) => ({
      eventId: event.eventId,
      evidenceId: event.evidenceId,
      eventType: event.eventType,
      institutionId: event.institutionId,
      timestamp: event.timestamp,
    })),
  };
  const timeoutHours = configuredTimeoutHours(process.env.TRANSFER_ACK_TIMEOUT_HOURS);
  const assessment = assessTransfer(fixture, timeoutHours);

  const relatedCustodyFindings = custodyAudit?.findings.filter((finding) =>
    finding.relatedTransferId === transfer.transferId,
  ) ?? [];

  return {
    transferId: transfer.transferId,
    evidenceId: transfer.evidenceId,
    sendingInstitution: {
      institutionId: transfer.sendingInstitutionId,
      institutionName: transfer.sendingInstitution.name,
    },
    receivingInstitution: {
      institutionId: transfer.receivingInstitutionId,
      institutionName: transfer.receivingInstitution.name,
    },
    sourceReportedStatus: transfer.transferStatus,
    initiationTimestamp: transfer.initiationTimestamp.toISOString(),
    acknowledgementTimestamp: transfer.acknowledgementTimestamp?.toISOString() ?? null,
    acknowledgementTimeoutHours: timeoutHours,
    elapsedCompletedTransferMs: transfer.acknowledgementTimestamp
      ? transfer.acknowledgementTimestamp.getTime() - transfer.initiationTimestamp.getTime()
      : null,
    monitoringState: assessment.monitoringState,
    elapsedAwaitingAcknowledgementMs: assessment.elapsedAwaitingAcknowledgementMs,
    initiationEvent: (() => {
      const event = events.find((item) => item.eventId === transfer.initiationEventRef);
      return event
        ? {
            eventId: event.eventId,
            eventType: event.eventType,
            evidenceId: event.evidenceId,
            institutionId: event.institutionId,
            institutionName: event.institution.name,
            timestamp: event.timestamp.toISOString(),
            sequenceNumber: event.sequenceNumber,
            signaturePresent: event.digitalSignature.length > 0,
            signingKeyId: event.signingKeyId,
            cardanoTransactionReference: event.cardanoTransactionRef,
          }
        : null;
    })(),
    receiptEvent: (() => {
      const event = events.find((item) => item.eventId === transfer.receiptEventRef);
      return event
        ? {
            eventId: event.eventId,
            eventType: event.eventType,
            evidenceId: event.evidenceId,
            institutionId: event.institutionId,
            institutionName: event.institution.name,
            timestamp: event.timestamp.toISOString(),
            sequenceNumber: event.sequenceNumber,
            signaturePresent: event.digitalSignature.length > 0,
            signingKeyId: event.signingKeyId,
            cardanoTransactionReference: event.cardanoTransactionRef,
          }
        : null;
    })(),
    transferTimeline: events.map((event) => ({
      eventId: event.eventId,
      eventType: event.eventType,
      evidenceId: event.evidenceId,
      institutionId: event.institutionId,
      institutionName: event.institution.name,
      timestamp: event.timestamp.toISOString(),
      sequenceNumber: event.sequenceNumber,
      signaturePresent: event.digitalSignature.length > 0,
      signingKeyId: event.signingKeyId,
      cardanoTransactionReference: event.cardanoTransactionRef,
      isDemo: event.isDemo,
    })),
    expectedReceipt:
      `Receipt acknowledgement by ${transfer.receivingInstitutionId} after initiation`,
    observedReceipt: transfer.acknowledgementTimestamp
      ? transfer.acknowledgementTimestamp.toISOString()
      : "No acknowledgement timestamp recorded",
    findings: assessment.findings,
    relatedCustodyFindings,
    alerts,
    verificationAvailability: {
      signatureRecordCount: signatureRecords,
      blockchainRecordCount: blockchainRecords,
      independentSignatureVerificationPerformed: false,
      independentBlockchainVerificationPerformed: false,
    },
    dataProvenance: {
      source: "oversight_transfer_index",
      sourceReferences: transfer.sourceReferences,
      isDemo: transfer.isDemo,
    },
    limitations: [
      "Source-reported status is not independent acceptance or physical possession.",
      "Missing receipt does not establish wrongdoing.",
      "Signature and blockchain verification results are not inferred.",
    ],
  };
}
