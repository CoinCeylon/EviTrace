import axios from 'axios'

const baseURL =
  import.meta.env.VITE_OVERSIGHT_API_URL?.trim() ||
  (import.meta.env.PROD
    ? window.location.origin
    : 'http://localhost:4004')

export const apiClient = axios.create({
  baseURL,
  timeout: 10_000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
})