import { apiClient } from './apiClient'
import type { TransferListResponse, TransferSummary } from '../types/transfers'

export interface TransferFilters {
  transferId?: string
  evidenceId?: string
  sendingInstitution?: string
  receivingInstitution?: string
  transferStatus?: string
  acknowledgement?: 'RECEIVED' | 'MISSING'
  dateFrom?: string
  dateTo?: string
  page: number
  pageSize: number
}

export async function getTransfers(filters: TransferFilters, signal?: AbortSignal) {
  const response = await apiClient.get<TransferListResponse>('/api/transfers', {
    signal,
    params: {
      transferId: filters.transferId || undefined,
      evidenceId: filters.evidenceId || undefined,
      sendingInstitution: filters.sendingInstitution || undefined,
      receivingInstitution: filters.receivingInstitution || undefined,
      transferStatus: filters.transferStatus || undefined,
      acknowledgement: filters.acknowledgement || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      page: filters.page,
      pageSize: filters.pageSize,
    },
  })
  return response.data
}

export async function getTransferSummary(signal?: AbortSignal) {
  const response = await apiClient.get<TransferSummary>('/api/transfers/summary', { signal })
  return response.data
}

export async function getTransferDetail(transferId: string, signal?: AbortSignal) {
  const response = await apiClient.get(
    `/api/transfers/${encodeURIComponent(transferId)}`,
    { signal },
  )
  return response.data
}
