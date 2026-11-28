import { apiClient } from './apiClient'
import type { CustodyAuditResult } from '../types/custodyAudit'

export async function getCustodyAudit(
  evidenceId: string,
  signal?: AbortSignal,
): Promise<CustodyAuditResult> {
  const response = await apiClient.get<CustodyAuditResult>(
    `/api/custody-audit/${encodeURIComponent(evidenceId)}`,
    { signal },
  )
  return response.data
}
