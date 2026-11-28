export interface BlockchainStatus {
  configuredNetwork: string
  providerType: string
  configurationAvailability: string
  providerConnectivity: string
  commitmentProtocolAvailability: string
  integrationReadiness: string
  relevantContractContext: string
  limitations: string[]
}

export interface BlockchainEventResult {
  eventId: string
  evidenceId: string
  institutionId: string
  institutionName?: string
  eventType: string
  recordedTransactionReference: string | null
  recordedHash: string
  reconstructedHash: string | null
  localHashIntegrity: string
  transactionReferenceAvailability: string
  transactionLookup: string
  commitmentComparison: string
  confirmationStatus: string
  blockReference: string | null
  blockHeight: number | null
  slot: number | null
  confirmations: number | null
  expectedCommitment: null
  observedCommitment: null
  relevantContractContext: string
  overallAssessment: string
  findings: Array<{ code: string; severity: string; description: string; expected: string; observed: string; limitations: string }>
  limitations: string[]
}

export interface EvidenceBlockchainResult {
  evidenceId: string
  caseId: string | null
  verificationTimestamp: string
  eventsInspected: number
  eventsWithTransactionReferences: number
  eventsWithoutTransactionReferences: number
  verifiedCommitmentCount: number
  mismatchCount: number
  pendingCount: number
  unavailableCount: number
  overallCoverage: string
  perEventResults: BlockchainEventResult[]
  dataProvenance: string | null
  isDemo: boolean
  limitations: string[]
}
