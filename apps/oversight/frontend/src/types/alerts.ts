export interface AlertSummary {
  severity: Record<string, number>
  status: Record<string, number>
  category: Record<string, number>
  open: number
  resolved: number
}

export interface AlertDirectoryItem {
  alertId: string
  category: string
  severity: string
  evidenceId: string | null
  eventId: string | null
  transferId: string | null
  institutionId: string | null
  institution: { name: string } | null
  detectionTimestamp: string
  status: string
  assignedReviewer: { id: string; fullName: string } | null
  isDemo: boolean
  description: string
}
