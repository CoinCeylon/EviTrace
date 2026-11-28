export type AuditClassification =
  | "CONSISTENT"
  | "INCOMPLETE"
  | "INCONSISTENT"
  | "UNABLE_TO_VERIFY";

export type FindingCategory =
  | "EVENT_SEQUENCE"
  | "CUSTODY_WORKFLOW"
  | "EVENT_HASH"
  | "HASH_CHAIN"
  | "CUSTODY_INTERPRETATION"
  | "SIGNATURE_VERIFICATION"
  | "BLOCKCHAIN_VERIFICATION";

export type FindingSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface AuditFinding {
  code: string;
  category: FindingCategory;
  severity: FindingSeverity;
  classification: AuditClassification;
  description: string;
  relatedEventId?: string;
  relatedTransferId?: string;
  expected?: string;
  observed?: string;
  explanation: string;
  limitations: string;
}

export interface DimensionResult {
  classification: AuditClassification;
  passedChecks: number;
  failedChecks: number;
  incompleteChecks: number;
  unavailableChecks: number;
  findings: AuditFinding[];
}
