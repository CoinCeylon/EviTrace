export type PendingStatus = "INITIATED" | "SUBMITTED" | "AWAITING_RECEIPT";

export interface TransferFixture {
  transferId: string;
  evidenceId: string;
  sendingInstitutionId: string;
  receivingInstitutionId: string;
  transferStatus: string;
  initiationTimestamp: Date;
  acknowledgementTimestamp: Date | null;
  initiationEventRef: string | null;
  receiptEventRef: string | null;
  events: Array<{
    eventId: string;
    evidenceId: string;
    eventType: string;
    institutionId: string;
    timestamp: Date;
  }>;
}

export interface TransferFinding {
  code: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  transferId: string;
  relatedEventId?: string;
  description: string;
  expected: string;
  observed: string;
  limitations: string;
}

export type TransferMonitoringState =
  | "ACKNOWLEDGEMENT_RECEIVED"
  | "AWAITING_ACKNOWLEDGEMENT"
  | "OVERDUE_ACKNOWLEDGEMENT"
  | "RECEIVED_AFTER_PERIOD"
  | "NOT_PENDING"
  | "UNABLE_TO_CALCULATE";

export function configuredTimeoutHours(value: string | undefined): number {
  const parsed = value === undefined ? 24 : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 8760) return 24;
  return parsed;
}

export function assessTransfer(
  transfer: TransferFixture,
  timeoutHours: number,
  referenceTime: Date = new Date(),
) {
  const findings: TransferFinding[] = [];
  const pendingStatuses: PendingStatus[] = ["INITIATED", "SUBMITTED", "AWAITING_RECEIPT"];
  const isPending = pendingStatuses.includes(transfer.transferStatus as PendingStatus);

  const initiation = transfer.initiationEventRef
    ? transfer.events.find((event) =>
        event.eventId === transfer.initiationEventRef &&
        event.eventType === "TRANSFER_INITIATION",
      )
    : undefined;
  const receipts = transfer.events.filter((event) =>
    event.eventType === "RECEIPT_ACKNOWLEDGEMENT",
  ).filter((event) =>
    transfer.receiptEventRef
      ? event.eventId === transfer.receiptEventRef
      : transfer.receivingInstitutionId === event.institutionId,
  );
  const duplicateReceipts = receipts.length > 1
    ? receipts
    : [];
  const receipt = receipts[0];

  if (!initiation) {
    findings.push({
      code: "INITIATION_EVENT_MISSING",
      severity: "MEDIUM",
      transferId: transfer.transferId,
      relatedEventId: transfer.initiationEventRef ?? undefined,
      description: "The transfer initiation event is missing or could not be matched.",
      expected: "A matching transfer initiation event",
      observed: transfer.initiationEventRef ?? "No initiation event reference",
      limitations: "Ambiguous references are not guessed.",
    });
  } else {
    if (initiation.institutionId !== transfer.sendingInstitutionId) {
      findings.push({
        code: "SENDER_INSTITUTION_MISMATCH",
        severity: "HIGH",
        transferId: transfer.transferId,
        relatedEventId: initiation.eventId,
        description: "The initiation event sender differs from the transfer sender.",
        expected: transfer.sendingInstitutionId,
        observed: initiation.institutionId,
        limitations: "Source-record inconsistency only.",
      });
    }
    if (initiation.evidenceId !== transfer.evidenceId) {
      findings.push({
        code: "INITIATION_EVIDENCE_MISMATCH",
        severity: "HIGH",
        transferId: transfer.transferId,
        relatedEventId: initiation.eventId,
        description: "The initiation event references a different evidence item.",
        expected: transfer.evidenceId,
        observed: initiation.evidenceId,
        limitations: "Ambiguous evidence correlation is not guessed.",
      });
    }
  }

  if (!receipt && !transfer.acknowledgementTimestamp && !transfer.receiptEventRef) {
    findings.push({
      code: "MISSING_RECEIPT_ACKNOWLEDGEMENT",
      severity: "MEDIUM",
      transferId: transfer.transferId,
      description: "No receipt acknowledgement is recorded.",
      expected: "A matching receipt acknowledgement",
      observed: "No receipt event or acknowledgement timestamp",
      limitations: "A missing receipt does not establish wrongdoing.",
    });
  } else if (!receipt) {
    findings.push({
      code: "RECEIPT_REFERENCE_AMBIGUOUS",
      severity: "HIGH",
      transferId: transfer.transferId,
      relatedEventId: transfer.receiptEventRef ?? undefined,
      description: "The acknowledgement timestamp or reference cannot be matched to a receipt event.",
      expected: "A matching receipt acknowledgement event",
      observed: transfer.receiptEventRef ?? "Acknowledgement timestamp only",
      limitations: "The local source records are ambiguous.",
    });
  } else {
    if (receipt.institutionId !== transfer.receivingInstitutionId) {
      findings.push({
        code: "RECEIVER_INSTITUTION_MISMATCH",
        severity: "HIGH",
        transferId: transfer.transferId,
        relatedEventId: receipt.eventId,
        description: "The receipt institution differs from the intended receiver.",
        expected: transfer.receivingInstitutionId,
        observed: receipt.institutionId,
        limitations: "No physical arrival conclusion is made.",
      });
    }
    if (receipt.evidenceId !== transfer.evidenceId) {
      findings.push({
        code: "RECEIPT_EVIDENCE_MISMATCH",
        severity: "HIGH",
        transferId: transfer.transferId,
        relatedEventId: receipt.eventId,
        description: "The receipt event references a different evidence item.",
        expected: transfer.evidenceId,
        observed: receipt.evidenceId,
        limitations: "Source records are contradictory.",
      });
    }
    if (Number.isNaN(receipt.timestamp.getTime()) ||
        Number.isNaN(transfer.initiationTimestamp.getTime()) ||
        receipt.timestamp < transfer.initiationTimestamp) {
      findings.push({
        code: "RECEIPT_BEFORE_INITIATION",
        severity: "HIGH",
        transferId: transfer.transferId,
        relatedEventId: receipt.eventId,
        description: "The receipt timestamp is unavailable or precedes initiation.",
        expected: "Receipt timestamp at or after initiation",
        observed: Number.isNaN(receipt.timestamp.getTime())
          ? "Invalid receipt timestamp"
          : receipt.timestamp.toISOString(),
        limitations: "Institution clocks remain unverified.",
      });
    }
  }

  if (duplicateReceipts.length > 1) {
    findings.push({
      code: "DUPLICATE_RECEIPT_ACKNOWLEDGEMENT",
      severity: "HIGH",
      transferId: transfer.transferId,
      description: "Multiple receipt acknowledgements match this transfer.",
      expected: "One unambiguous receipt acknowledgement",
      observed: `${duplicateReceipts.length} matching receipt events`,
      limitations: "Conflicting receipts are preserved.",
    });
  }

  if (transfer.transferStatus === "ACCEPTED" && !receipt) {
    findings.push({
      code: "ACCEPTED_WITHOUT_RECEIPT",
      severity: "HIGH",
      transferId: transfer.transferId,
      description: "The source status is accepted but no matching receipt exists.",
      expected: "Accepted status with a receipt acknowledgement",
      observed: "Accepted status without a matched receipt",
      limitations: "This is a source-record inconsistency.",
    });
  }
  if (isPending && receipt) {
    findings.push({
      code: "PENDING_STATUS_WITH_RECEIPT",
      severity: "MEDIUM",
      transferId: transfer.transferId,
      relatedEventId: receipt.eventId,
      description: "The transfer remains pending despite a matching receipt event.",
      expected: "Source status consistent with receipt",
      observed: `${transfer.transferStatus} with receipt present`,
      limitations: "No physical arrival conclusion is made.",
    });
  }

  let monitoringState: TransferMonitoringState;
  let elapsedAwaitingAcknowledgementMs: number | null = null;

  if (receipt || transfer.acknowledgementTimestamp) {
    if (initiation && transfer.acknowledgementTimestamp &&
        transfer.acknowledgementTimestamp > transfer.initiationTimestamp) {
      const elapsedMs = transfer.acknowledgementTimestamp.getTime() - transfer.initiationTimestamp.getTime();
      const timeoutMs = timeoutHours * 60 * 60 * 1000;
      monitoringState = elapsedMs > timeoutMs ? "RECEIVED_AFTER_PERIOD" : "ACKNOWLEDGEMENT_RECEIVED";
    } else if (receipt) {
      monitoringState = "ACKNOWLEDGEMENT_RECEIVED";
    } else {
      monitoringState = "UNABLE_TO_CALCULATE";
    }
  } else if (!isPending) {
    monitoringState = "NOT_PENDING";
  } else if (Number.isNaN(transfer.initiationTimestamp.getTime())) {
    monitoringState = "UNABLE_TO_CALCULATE";
  } else {
    elapsedAwaitingAcknowledgementMs = referenceTime.getTime() - transfer.initiationTimestamp.getTime();
    monitoringState = elapsedAwaitingAcknowledgementMs > timeoutHours * 60 * 60 * 1000
      ? "OVERDUE_ACKNOWLEDGEMENT"
      : "AWAITING_ACKNOWLEDGEMENT";
  }

  return { findings, monitoringState, elapsedAwaitingAcknowledgementMs };
}
