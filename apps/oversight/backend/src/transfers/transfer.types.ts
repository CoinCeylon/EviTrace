export type TransferStatus =
  | "INITIATED"
  | "SUBMITTED"
  | "AWAITING_RECEIPT"
  | "ACCEPTED"
  | "REJECTED"
  | "FAILED"
  | "CANCELLED";

export type TransferMonitoringState =
  | "ACKNOWLEDGEMENT_RECEIVED"
  | "AWAITING_ACKNOWLEDGEMENT"
  | "OVERDUE_ACKNOWLEDGEMENT"
  | "RECEIVED_AFTER_PERIOD"
  | "NOT_PENDING"
  | "UNABLE_TO_CALCULATE";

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

export interface TransferListItem {
  transferId: string;
  evidenceId: string;
  sendingInstitution: { institutionId: string; institutionName: string };
  receivingInstitution: { institutionId: string; institutionName: string };
  initiationTimestamp: string;
  acknowledgementTimestamp: string | null;
  sourceReportedStatus: TransferStatus;
  initiationEventRef: string | null;
  receiptEventRef: string | null;
  acknowledgementAvailable: boolean;
  elapsedAwaitingAcknowledgementMs: number | null;
  elapsedCompletedTransferMs: number | null;
  monitoringState: TransferMonitoringState;
  isDemo: boolean;
  provenance: "oversight_transfer_index";
}
