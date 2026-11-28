export type BlockchainOverallState =
  | "VERIFIED"
  | "COMMITMENT_MISMATCH"
  | "LOCAL_HASH_MISMATCH"
  | "MISSING_TRANSACTION_REFERENCE"
  | "INVALID_TRANSACTION_REFERENCE"
  | "TRANSACTION_NOT_FOUND"
  | "NETWORK_MISMATCH"
  | "COMMITMENT_NOT_FOUND"
  | "UNSUPPORTED_COMMITMENT_FORMAT"
  | "CONTRACT_CONTEXT_MISMATCH"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_UNAVAILABLE"
  | "CONFIRMATION_PENDING"
  | "UNABLE_TO_VERIFY";

export interface BlockchainFinding {
  code: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  relatedEventId?: string;
  expected: string;
  observed: string;
  limitations: string;
}
