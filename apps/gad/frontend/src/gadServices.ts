// Browser-only practice helpers and proposed backend contracts. No real institutional credentials.
export type TransactionStatus = 'Pending' | 'Submitted' | 'Confirmed' | 'Failed' | 'Awaiting initiator' | 'Awaiting supervisor' | 'Awaiting treasurer' | 'Rejected'
export type Transaction = { status: TransactionStatus; txId?: string; updatedAt?: string; error?: string; intent?: {id:string}; approvals?: unknown[] }
export type Receipt = { transferId: string; evidenceId: string; caseId: string; examinationRef: string; officerRef: string; receivedAt: string; condition: string; sealCondition: string; sealNumber: string; observations: string; acknowledgementId: string; signature?: string; commitment?: string; delivery?: string }
export type Report = { reportId: string; version: number; examinationRef: string; generatedAt: string; officerRef: string; sha256: string; file: Blob; signature?: string; commitment?: string }
export type Attachment = { id: string; name: string; file: Blob; sha256: string; uploadedAt: string; source: string }
export const examinationRef = (transferId: string) => `GAD-EX-${transferId}`
export async function hashFile(file: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 requires localhost or HTTPS.')
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('')
}
// Small, valid one-page ASCII PDF. No dependencies, no personal or real evidence data.
export function makePdf(lines: string[]): Blob {
  const escape = (s: string) => s.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&')
  const stream = ['BT /F1 11 Tf 45 785 Td 18 TL', ...lines.map((s,i) => `${i ? 'T* ' : ''}(${escape(s)}) Tj`), 'ET'].join('\n') + '\n'
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}endstream`]
  let pdf = '%PDF-1.4\n'; const offsets = [0]
  objects.forEach((obj,i) => { offsets.push(pdf.length); pdf += `${i+1} 0 obj\n${obj}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n` + offsets.slice(1).map(o => `${String(o).padStart(10,'0')} 00000 n \n`).join('') + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Blob([pdf], {type:'application/pdf'})
}
export async function generatePracticeReport(info: { transferId: string; caseId: string; evidenceId: string; description: string; officerRef: string; completedAt: string }): Promise<Report> {
  const reportId = `GAD-RPT-${info.transferId}`, generatedAt = new Date().toISOString()
  const ref = examinationRef(info.transferId)
  const file = makePdf(['EVITRACE - GOVERNMENT ANALYST DEPARTMENT (SIMULATED)', 'FICTIONAL FORENSIC EXAMINATION REPORT - NOT OFFICIAL', '', `Report reference: ${reportId}`, 'Version: 1', `Examination reference: ${ref}`, `Transfer: ${info.transferId}`, `Case: ${info.caseId}`, `Evidence: ${info.evidenceId} (${info.description})`, `Practice officer: ${info.officerRef}`, `Examination completed: ${info.completedAt}`, `Generated: ${generatedAt}`, '', 'Fictional examination summary:', 'The practice examination is complete. No real forensic findings', 'are asserted by this demonstration report.', '', 'This file is generated in the browser for training only.', 'No institutional signature or real blockchain commitment.'])
  return { reportId, version: 1, examinationRef: ref, generatedAt, officerRef: info.officerRef, file, sha256: await hashFile(file) }
}
// Proposed routes only: use after agreeing the API with the team. Never embed keys or credentials.
export class GadApi {
  constructor(private readonly baseUrl: string) {}
  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers)
    if (!headers.has('Accept')) headers.set('Accept', 'application/json')
    const response = await fetch(this.baseUrl.replace(/\/$/,'') + path, { ...init, credentials: 'include', headers })
    if (!response.ok) throw new Error(`GAD API request failed (${response.status})`)
    return await response.json() as T
  }
  async file(path: string): Promise<Blob> {
    const response = await fetch(this.baseUrl.replace(/\/$/,'') + path, {credentials:'include'})
    if (!response.ok) throw new Error(`Document access failed (${response.status})`)
    return response.blob()
  }
  upload<T>(path: string, file: File) { const body = new FormData(); body.append('file',file); return this.request<T>(path,{method:'POST',body}) }
}
