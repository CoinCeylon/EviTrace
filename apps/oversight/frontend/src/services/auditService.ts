import { apiClient } from './apiClient'

export async function getAuditLogs(signal?: AbortSignal) {
  const response = await apiClient.get('/api/audit-logs', { signal })
  return response.data
}
