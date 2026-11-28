import { apiClient } from './apiClient'
import type { EvidenceSignatureResult, PublicKeyRecord } from '../types/signatures'

export async function getSignatureKeys(signal?: AbortSignal) {
  const response = await apiClient.get<{ data: PublicKeyRecord[] }>(
    '/api/signatures/keys',
    { signal },
  )
  return response.data
}

export async function verifyEvidenceSignatures(evidenceId: string, signal?: AbortSignal) {
  const response = await apiClient.get<EvidenceSignatureResult>(
    `/api/signatures/evidence/${encodeURIComponent(evidenceId)}`,
    { signal },
  )
  return response.data
}
