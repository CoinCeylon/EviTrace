export interface EvidenceListItem {
  evidenceId: string;
  caseId: string | null;
  evidenceType: string | null;
  registeringInstitution: { institutionId: string; institutionName: string };
  recordedCurrentCustodian: { institutionId: string; institutionName: string } | null;
  sourceReportedWorkflowStatus: string;
  registrationTimestamp: string;
  latestRecordedActivity: string | null;
  provenance: string | null;
  isDemo: boolean;
}

export interface EvidenceListResponse {
  data: EvidenceListItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  isSyntheticDataset: boolean;
  limitations: { liveVerification: string; custody: string };
  generatedAt: string;
}

export interface EvidenceTimelineItem {
  eventId: string;
  eventType: string;
  institutionId: string;
  institutionName: string;
  sourceInstitutionId: string;
  sourceInstitutionName: string;
  timestamp: string;
  sequenceNumber: number;
  relatedTransferReference: string | null;
  previousEventHash: string | null;
  currentEventHash: string;
  signatureReferencePresent: boolean;
  signatureKeyId: string | null;
  cardanoTransactionReference: string | null;
  isDemo: boolean;
}
