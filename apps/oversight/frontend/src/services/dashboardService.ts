import { apiClient } from './apiClient'
import type { DashboardResponse } from '../types/dashboard'

export async function getDashboard(signal?: AbortSignal): Promise<DashboardResponse> {
  const response = await apiClient.get<DashboardResponse>('/api/dashboard', { signal })
  return response.data
}
