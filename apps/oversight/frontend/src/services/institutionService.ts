import { apiClient } from './apiClient'
import type {
  InstitutionActivityResponse,
  InstitutionDetail,
  InstitutionListResponse,
} from '../types/institutions'

export async function getInstitutions(signal?: AbortSignal): Promise<InstitutionListResponse> {
  const response = await apiClient.get<InstitutionListResponse>('/api/institutions', { signal })
  return response.data
}

export async function getInstitution(
  institutionId: string,
  signal?: AbortSignal,
): Promise<InstitutionDetail> {
  const response = await apiClient.get<InstitutionDetail>(`/api/institutions/${encodeURIComponent(institutionId)}`, { signal })
  return response.data
}

export interface ActivityFilters {
  page: number
  pageSize: number
  eventType?: string
  dateFrom?: string
  dateTo?: string
}

export async function getInstitutionActivity(
  institutionId: string,
  filters: ActivityFilters,
  signal?: AbortSignal,
): Promise<InstitutionActivityResponse> {
  const response = await apiClient.get<InstitutionActivityResponse>(
    `/api/institutions/${encodeURIComponent(institutionId)}/activity`,
    {
      signal,
      params: {
        page: filters.page,
        pageSize: filters.pageSize,
        eventType: filters.eventType || undefined,
        dateFrom: filters.dateFrom || undefined,
        dateTo: filters.dateTo || undefined,
      },
    },
  )
  return response.data
}
