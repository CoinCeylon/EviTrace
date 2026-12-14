import { apiClient } from './apiClient'
import type { BlockchainStatus, EvidenceBlockchainResult } from '../types/blockchain'

export async function getBlockchainStatus(signal?: AbortSignal) {
  const response = await apiClient.get<BlockchainStatus>('/api/blockchain/status', { signal })
  return response.data
}

export async function verifyEvidenceBlockchain(evidenceId: string, signal?: AbortSignal) {
  const response = await apiClient.get<EvidenceBlockchainResult>(
    `/api/blockchain/evidence/${encodeURIComponent(evidenceId)}`,
    { signal },
  )
  return response.data
}

export async function getBlockchainTransactions(signal?: AbortSignal) {
  const response = await apiClient.get('/api/blockchain/transactions', { signal })
  return response.data
}
