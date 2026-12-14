import type { PracticeRejection } from './RejectionForm'
import type { Inspection } from './InspectionForm'
type DigitalCheck = {
  name: string
  result: 'pass' | 'missing' | 'unavailable' | 'mismatch'
  message: string
}

export type Transfer = {
  transferId: string
  caseId: string
  evidenceId: string
  description: string
  expectedSeal: string
  attachedFiles: string[]
  checks: DigitalCheck[]
  custodyHistory: string[]
}

type PracticeAcceptance = {
  transferId: string
  evidenceId: string
  decision: 'ACCEPTED'
}

export type DecisionInput = PracticeAcceptance | PracticeRejection

export type Decision = DecisionInput & {
  officerRef: string
  decidedAt: string
}

export type Status = 'AWAITING_ACCEPTANCE' | 'ACCEPTED' | 'REJECTED'

export const statusLabel: Record<Status, string> = {
  AWAITING_ACCEPTANCE: 'Awaiting acceptance',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
}

export const resultLabel: Record<DigitalCheck['result'], string> = {
  pass: 'Passed',
  missing: 'Missing',
  unavailable: 'Unavailable',
  mismatch: 'Mismatch',
}

export const transfers: Transfer[] = [
  {
    transferId: 'TR-002',
    caseId: 'CASE-001',
    evidenceId: 'EV-001',
    description: 'USB drive',
    expectedSeal: 'SEAL-002',
    attachedFiles: ['EV-001-package-photo.jpg'],
    checks: [
      {
        name: 'Sender signature',
        result: 'pass',
        message: 'Signature matches the sample transfer.',
      },
      {
        name: 'File fingerprints',
        result: 'pass',
        message: 'The sample photo fingerprint matches.',
      },
      {
        name: 'Cardano record',
        result: 'pass',
        message: 'Matching record in the practice data.',
      },
      {
        name: 'Custody history',
        result: 'pass',
        message: 'The expected handovers are present.',
      },
    ],
    custodyHistory: [
      'Police A registered EV-001.',
      'Police B acknowledged receipt from Police A.',
      'Police B submitted EV-001 to GAD under TR-002.',
    ],
  },
  {
    transferId: 'TR-003',
    caseId: 'CASE-002',
    evidenceId: 'EV-002',
    description: 'Memory card',
    expectedSeal: 'SEAL-003',
    attachedFiles: [],
    checks: [
      {
        name: 'Sender signature',
        result: 'missing',
        message: 'No sender signature was received.',
      },
      {
        name: 'File fingerprints',
        result: 'missing',
        message: 'The expected attachment has not been received.',
      },
      {
        name: 'Cardano record',
        result: 'unavailable',
        message: 'Record lookup unavailable.',
      },
      {
        name: 'Custody history',
        result: 'missing',
        message: 'The earlier handover to Police B is missing.',
      },
    ],
    custodyHistory: ['Police B submitted EV-002 to GAD under TR-003.'],
  },
]

export function acceptanceBlockers(
  transfer: Transfer,
  inspection?: Inspection,
): string[] {
  const reasons: string[] = []

  if (!inspection) {
    reasons.push('Save the physical inspection first.')
  } else {
    if (inspection.sealCondition !== 'Intact') {
      reasons.push('Acceptance requires an intact seal.')
    }
    if (!inspection.sealNumber) {
      reasons.push('Record the seal number observed on the package.')
    } else if (inspection.sealNumber !== transfer.expectedSeal) {
      reasons.push(
        `Seal mismatch. Police B recorded ${transfer.expectedSeal}. ` +
          `The officer observed ${inspection.sealNumber}.`,
      )
    }
    if (inspection.condition === 'Damaged' && !inspection.discrepancy.trim()) {
      reasons.push('Record a note describing the damaged outer wrapping.')
    }
  }

  for (const check of transfer.checks) {
    if (check.result !== 'pass') {
      reasons.push(`${check.name}: ${check.message}`)
    }
  }

  return reasons
}
