export interface EvidenceListItem {
  evidenceId: string
  caseId: string | null
  evidenceType: string | null
  registeringInstitution: { institutionId: string; institutionName: string }
  recordedCurrentCustodian: { institutionId: string; institutionName: string } | null
  sourceReportedWorkflowStatus: string
  registrationTimestamp: string
  latestRecordedActivity: string | null
  provenance: string | null
  isDemo: boolean
}

export interface EvidenceListResponse {
  data: EvidenceListItem[]
  pagination: {
    page: number
    pageSize: number
    totalItems: number
    totalPages: number
  }
  isSyntheticDataset: boolean
  limitations: { liveVerification: string; custody: string }
  generatedAt: string
}

export interface EvidenceTimelineItem {
  eventId: string
  eventType: string
  institutionId: string
  institutionName: string
  sourceInstitutionId: string
  sourceInstitutionName: string
  timestamp: string
  sequenceNumber: number
  relatedTransferReference: string | null
  previousEventHash: string | null
  currentEventHash: string
  signatureReferencePresent: boolean
  signatureKeyId: string | null
  cardanoTransactionReference: string | null
  isDemo: boolean
}

export interface EvidenceProfile {
  evidenceId: string
  caseId: string | null
  evidenceType: string | null
  registeringInstitution: { institutionId: string; institutionName: string }
  recordedCurrentCustodian: { institutionId: string; institutionName: string } | null
  sourceReportedWorkflowStatus: string
  registrationTimestamp: string
  latestRecordedActivity: { eventId: string; eventType: string; timestamp: string } | null
  eventCount: number
  transferCount: number
  relatedAlertCount: number
  relatedTransfers: Array<{
    transferId: string
    transferStatus: string
    sendingInstitution: { institutionId: string; institutionName: string }
    receivingInstitution: { institutionId: string; institutionName: string }
    initiationTimestamp: string
    acknowledgementTimestamp: string | null
    initiationEventRef: string | null
    receiptEventRef: string | null
    isDemo: boolean
    receiptRecorded: boolean
  }>
  examinationAndReportReferences: Array<{
    eventId: string
    eventType: string
    timestamp: string
    isDemo: boolean
  }>
  verificationSummaries: {
    blockchainRecordCount: number
    signatureRecordCount: number
    successfulVerificationCount: number
    independentVerificationPerformed: boolean
  }
  dataProvenance: { source: string | null; isDemo: boolean }
  verificationLimitations: {
    custody: string
    signature: string
    hash: string
    blockchain: string
  }
}

export interface EvidenceTimelineResponse {
  evidenceId: string
  timeline: EvidenceTimelineItem[]
  isDemo: boolean
  limitations: {
    custodyValidation: string
    sequenceValidation: string
  }
}
