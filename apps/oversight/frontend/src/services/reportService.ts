import { apiClient } from './apiClient'

export async function getReportTypes(signal?: AbortSignal) {
  const response = await apiClient.get('/api/reports/types', { signal })
  return response.data
}

export async function generateReport(
  reportType: string,
  subject: string,
  dateFrom?: string,
  dateTo?: string,
  signal?: AbortSignal,
) {
  let url = ''
  if (reportType === 'EVIDENCE_INTEGRITY_AUDIT') url = `/api/reports/evidence/${encodeURIComponent(subject)}`
  if (reportType === 'CHAIN_OF_CUSTODY') url = `/api/reports/custody/${encodeURIComponent(subject)}`
  if (reportType === 'INCIDENT_INVESTIGATION') url = `/api/reports/incidents/${encodeURIComponent(subject)}`
  if (reportType === 'INSTITUTION_COMPLIANCE') url = `/api/reports/institutions/${encodeURIComponent(subject)}`
  if (reportType === 'BLOCKCHAIN_VERIFICATION') url = `/api/reports/blockchain/${encodeURIComponent(subject)}`
  if (reportType === 'EXECUTIVE_OVERSIGHT_SUMMARY') url = '/api/reports/summary'
  if (!url) throw new Error('Unsupported report type')
  const response = await apiClient.get(url, {
    signal,
    params: dateFrom || dateTo
      ? { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }
      : undefined,
  })
  return response.data
}
