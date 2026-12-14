export interface PublicKeyRecord {
  keyId: string
  institutionId: string
  institutionName: string
  algorithm: string
  keyVersion: number
  fingerprint: string | null
  fingerprintRepresentation: string
  registeredAt: string
  validFrom: string
  validUntil: string | null
  storedStatus: string
  isDemo: boolean
  institutionalIdentityTrust: string
}

export interface SignatureEventResult {
  eventId: string
  evidenceId: string
  institutionId: string
  eventType: string
  timestamp: string
  signatureAlgorithm: string
  signingKeyId: string | null
  keyFingerprint: string | null
  recordedHash: string
  calculatedHash: string | null
  hashIntegrity: string
  cryptographicSignatureResult: string
  cryptographicResult: string
  keyAssociation: string
  keyValidity: string
  institutionalTrust: string
  overallEventAssessment: string
  findings: Array<{ code: string; description: string }>
  limitations: string[]
}

export interface EvidenceSignatureResult {
  evidenceId: string
  caseIdReference: string | null
  verificationTimestamp: string
  eventsInspected: number
  validSignatureCount: number
  invalidSignatureCount: number
  missingSignatureCount: number
  unknownKeyCount: number
  unavailableCheckCount: number
  overallSignatureCoverage: string
  eventResults: SignatureEventResult[]
  isDemo: boolean
  dataProvenance: string | null
  limitations: string[]
}
