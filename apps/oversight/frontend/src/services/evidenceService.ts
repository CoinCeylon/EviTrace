import { apiClient } from './apiClient'
import type {
  EvidenceListResponse,
  EvidenceProfile,
  EvidenceTimelineResponse,
} from '../types/evidence'

export interface EvidenceFilters {
  evidenceId?: string
  caseId?: string
  search?: string
  evidenceType?: string
  registeringInstitution?: string
  currentCustodian?: string
  workflowStatus?: string
  dateFrom?: string
  dateTo?: string
  page: number
  pageSize: number
}

export async function getEvidenceDirectory(
  filters: EvidenceFilters,
  signal?: AbortSignal,
): Promise<EvidenceListResponse> {
  const response = await apiClient.get<EvidenceListResponse>('/api/evidence', {
    signal,
    params: {
      evidenceId: filters.evidenceId || undefined,
      caseId: filters.caseId || undefined,
      search: filters.search || undefined,
      evidenceType: filters.evidenceType || undefined,
      registeringInstitution: filters.registeringInstitution || undefined,
      currentCustodian: filters.currentCustodian || undefined,
      workflowStatus: filters.workflowStatus || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      page: filters.page,
      pageSize: filters.pageSize,
    },
  })
  return response.data
}

export async function getEvidenceProfile(
  evidenceId: string,
  signal?: AbortSignal,
): Promise<EvidenceProfile> {
  const response = await apiClient.get<EvidenceProfile>(
    `/api/evidence/${encodeURIComponent(evidenceId)}`,
    { signal },
  )
  return response.data
}

export async function getEvidenceTimeline(
  evidenceId: string,
  signal?: AbortSignal,
): Promise<EvidenceTimelineResponse> {
  const response = await apiClient.get<EvidenceTimelineResponse>(
    `/api/evidence/${encodeURIComponent(evidenceId)}/timeline`,
    { signal },
  )
  return response.data
}
