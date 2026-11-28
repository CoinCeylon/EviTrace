export type AuditClassification =
  | 'CONSISTENT'
  | 'INCOMPLETE'
  | 'INCONSISTENT'
  | 'UNABLE_TO_VERIFY'

export interface AuditFinding {
  code: string
  category: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  classification: AuditClassification
  description: string
  relatedEventId?: string
  relatedTransferId?: string
  expected?: string
  observed?: string
  explanation: string
  limitations: string
}

export interface DimensionResult {
  classification: AuditClassification
  passedChecks: number
  failedChecks: number
  incompleteChecks: number
  unavailableChecks: number
  findings: AuditFinding[]
}

export interface CustodyAuditEvent {
  eventId: string
  eventType: string
  evidenceId: string
  institutionId: string
  institutionName: string
  timestamp: string
  sequenceNumber: number
  previousEventHash: string | null
  currentEventHash: string
  signatureReferencePresent: boolean
  signingKeyId: string | null
  cardanoTransactionReference: string | null
  hashResult: string
  previousLinkResult: 'VALID' | 'MISSING' | 'MISMATCH' | 'NOT_APPLICABLE'
  findings: AuditFinding[]
  isDemo: boolean
}

export interface CustodyAuditResult {
  evidenceId: string
  caseId: string | null
  evidenceType: string | null
  recordedCurrentCustodian: { institutionId: string; institutionName: string } | null
  inferredCustodyState: {
    institutionId: string | null
    institutionName: string | null
    status: 'ESTABLISHED' | 'PENDING' | 'UNKNOWN'
  }
  overallClassification: AuditClassification
  auditGenerationTimestamp: string
  dataProvenance: 'oversight_database'
  isDemo: boolean
  totalEventsInspected: number
  totalChecks: number
  passedChecks: number
  failedChecks: number
  incompleteChecks: number
  unavailableChecks: number
  dimensions: {
    eventSequence: DimensionResult
    custodyWorkflow: DimensionResult
    eventHashIntegrity: DimensionResult
    hashChainIntegrity: DimensionResult
    custodyInterpretation: DimensionResult
    signatureVerificationCoverage: DimensionResult
    blockchainVerificationCoverage: DimensionResult
  }
  findings: AuditFinding[]
  timeline: CustodyAuditEvent[]
  limitations: string[]
}
