export type ReportType =
  | "EVIDENCE_INTEGRITY_AUDIT"
  | "CHAIN_OF_CUSTODY"
  | "INCIDENT_INVESTIGATION"
  | "INSTITUTION_COMPLIANCE"
  | "BLOCKCHAIN_VERIFICATION"
  | "EXECUTIVE_OVERSIGHT_SUMMARY";

export interface ReportMetadata {
  reportType: ReportType;
  reportReference: string;
  generatedAtUtc: string;
  generatedBy: {
    userId: string;
    fullName: string;
    role: string;
  };
  subjectIdentifier: string;
  applicableDateRange: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  syntheticDataIndicator: boolean;
  schemaVersion: "evitrace-report-v1";
  verificationCoverage: string;
  limitations: string[];
  dataDigestSha256: string;
}
