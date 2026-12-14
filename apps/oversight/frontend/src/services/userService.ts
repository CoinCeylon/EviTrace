import { apiClient } from './apiClient'

export async function getUsers(signal?: AbortSignal) {
  const response = await apiClient.get('/api/users', { signal })
  return response.data
}
