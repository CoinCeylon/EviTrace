import { apiClient } from './apiClient'
import type { AlertSummary } from '../types/alerts'

export async function getAlertSummary(signal?: AbortSignal) {
  const response = await apiClient.get<AlertSummary>('/api/alerts/summary', { signal })
  return response.data
}

export async function getAlerts(signal?: AbortSignal) {
  const response = await apiClient.get('/api/alerts', { signal })
  return response.data
}

export async function getAlertScanPreview(evidenceId?: string, signal?: AbortSignal) {
  const response = await apiClient.get('/api/alerts/scan-preview', {
    signal,
    params: evidenceId ? { evidenceId } : undefined,
  })
  return response.data
}

export async function getAlertDetail(alertId: string, signal?: AbortSignal) {
  const response = await apiClient.get(
    `/api/alerts/${encodeURIComponent(alertId)}`,
    { signal },
  )
  return response.data
}
