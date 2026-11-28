export type TransferStatus = 'INITIATED' | 'SUBMITTED' | 'AWAITING_RECEIPT' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'CANCELLED'
export type MonitoringState = 'ACKNOWLEDGEMENT_RECEIVED' | 'AWAITING_ACKNOWLEDGEMENT' | 'OVERDUE_ACKNOWLEDGEMENT' | 'RECEIVED_AFTER_PERIOD' | 'NOT_PENDING' | 'UNABLE_TO_CALCULATE'

export interface TransferListItem {
  transferId: string
  evidenceId: string
  sendingInstitution: { institutionId: string; institutionName: string }
  receivingInstitution: { institutionId: string; institutionName: string }
  initiationTimestamp: string
  acknowledgementTimestamp: string | null
  sourceReportedStatus: TransferStatus
  initiationEventRef: string | null
  receiptEventRef: string | null
  acknowledgementAvailable: boolean
  elapsedAwaitingAcknowledgementMs: number | null
  elapsedCompletedTransferMs: number | null
  monitoringState: MonitoringState
  isDemo: boolean
  provenance: 'oversight_transfer_index'
}

export interface TransferListResponse {
  data: TransferListItem[]
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number }
  acknowledgementTimeoutHours: number
  scope: string
  isSyntheticDataset: boolean
  generatedAt: string
}

export interface TransferSummary {
  total: number
  accepted: number
  pending: number
  rejected: number
  failed: number
  cancelled: number
  awaitingAcknowledgement: number
  overdueAcknowledgements: number
  acknowledgementTimeoutHours: number
  scope: string
  generatedAt: string
}
