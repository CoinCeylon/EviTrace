import { apiClient } from './apiClient'

export interface AuthUser {
  id: string
  fullName: string
  email: string
  role: 'ADMIN' | 'SENIOR_OFFICER' | 'AUDITOR' | 'REVIEWER' | 'READ_ONLY'
}

let csrfToken: string | null = null

export function setCsrfToken(value: string | null) {
  csrfToken = value
}

apiClient.interceptors.request.use((config) => {
  if (config.method && ['post', 'put', 'patch', 'delete'].includes(config.method.toLowerCase()) &&
      csrfToken) {
    config.headers['X-CSRF-Token'] = csrfToken
  }
  return config
})

export async function login(email: string, password: string) {
  const response = await apiClient.post<{ user: AuthUser; csrfToken: string }>('/api/auth/login', {
    email,
    password,
  })
  setCsrfToken(response.data.csrfToken)
  return response.data.user
}

export async function logout() {
  await apiClient.post('/api/auth/logout')
  setCsrfToken(null)
}

export async function getSession() {
  const response = await apiClient.get<{ user: AuthUser; csrfToken: string }>('/api/auth/me')
  setCsrfToken(response.data.csrfToken)
  return response.data.user
}
