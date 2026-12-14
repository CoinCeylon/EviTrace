export type DetectionCategory =
  | "INVALID_SIGNATURE"
  | "HASH_MISMATCH"
  | "BROKEN_HASH_CHAIN"
  | "INVALID_EVENT_SEQUENCE"
  | "MISSING_REGISTRATION"
  | "MISSING_RECEIPT_ACKNOWLEDGEMENT"
  | "OVERDUE_TRANSFER"
  | "INCORRECT_RECEIVING_INSTITUTION"
  | "CUSTODY_INCONSISTENCY"
  | "UNKNOWN_SIGNING_KEY"
  | "INVALID_OR_REVOKED_KEY"
  | "BLOCKCHAIN_COMMITMENT_MISMATCH";

export interface CandidateAlert {
  candidateId: string;
  category: DetectionCategory;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  evidenceId?: string;
  eventId?: string;
  transferId?: string;
  institutionId?: string;
  description: string;
  expected: string;
  observed: string;
  explanation: string;
  limitations: string;
  isDemo: boolean;
}
