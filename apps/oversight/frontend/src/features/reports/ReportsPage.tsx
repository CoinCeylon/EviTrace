import { FileBarChart, Printer, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getEvidenceDirectory } from '../../services/evidenceService'
import { generateReport } from '../../services/reportService'
import { PrintableReport } from './PrintableReport'
import { getAlerts } from '../../services/alertService'
import { getInstitutions } from '../../services/institutionService'
import {
  EvidenceReport,
  CustodyReport,
  IncidentReport,
  InstitutionReport,
  BlockchainReport,
  ExecutiveReport,
} from './reportRenderers'

const reportCards = [
  { type: 'EVIDENCE_INTEGRITY_AUDIT', title: 'Evidence Integrity Audit', description: 'Evidence identity, custody, hash, signature and transfer findings.', subject: 'Evidence' },
  { type: 'CHAIN_OF_CUSTODY', title: 'Chain-of-Custody Report', description: 'Chronological custody events and transfer acknowledgements.', subject: 'Evidence' },
  { type: 'INCIDENT_INVESTIGATION', title: 'Incident Investigation', description: 'Persisted alert findings, review history and limitations.', subject: 'Alert' },
  { type: 'INSTITUTION_COMPLIANCE', title: 'Institution Compliance', description: 'Institution activity, transfers and recorded incidents.', subject: 'Institution' },
  { type: 'BLOCKCHAIN_VERIFICATION', title: 'Blockchain Verification', description: 'Actual transaction references and Cardano integration coverage.', subject: 'Evidence' },
  { type: 'EXECUTIVE_OVERSIGHT_SUMMARY', title: 'Executive Oversight Summary', description: 'System-wide persisted counts and bounded activity.', subject: 'None' },
]

export function ReportsPage() {
  const [reportType, setReportType] = useState(reportCards[0].type)
  const [subject, setSubject] = useState('')
  const [evidenceOptions, setEvidenceOptions] = useState<Array<{ evidenceId: string; caseId: string | null }>>([])
  const [alertOptions, setAlertOptions] = useState<Array<{ alertId: string }>>([])
  const [institutionOptions, setInstitutionOptions] = useState<Array<{ institutionId: string; institutionName: string }>>([])
  const [report, setReport] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getEvidenceDirectory({ page: 1, pageSize: 100 }, controller.signal)
      .then((result) => setEvidenceOptions(result.data.map((item) => ({
        evidenceId: item.evidenceId,
        caseId: item.caseId,
      }))))
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) setEvidenceOptions([])
      })
    getAlerts(controller.signal)
      .then((result) => setAlertOptions(
        (result.data ?? []).map((item: { alertId: string }) => ({ alertId: item.alertId })),
      ))
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) setAlertOptions([])
      })
    getInstitutions(controller.signal)
      .then((result) => setInstitutionOptions(
        (result.institutions ?? []).map((item) => ({
          institutionId: item.institutionId,
          institutionName: item.institutionName,
        })),
      ))
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) setInstitutionOptions([])
      })
    return () => controller.abort()
  }, [])

  const runReport = useCallback(async (signal?: AbortSignal) => {
    const selected = reportCards.find((item) => item.type === reportType)
    if (!selected) return
    if (selected.subject !== 'None' && !subject.trim()) {
      setError(`Select or enter a ${selected.subject.toLowerCase()} identifier.`)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setReport(await generateReport(reportType, subject.trim(), undefined, undefined, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('The selected report subject was not found.')
      } else {
        setError('Unable to generate the report.')
      }
      setReport(null)
    } finally {
      setLoading(false)
    }
  }, [reportType, subject])

  const selectedCard = reportCards.find((item) => item.type === reportType)!

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="print:hidden">
        <PageHeader title="Oversight Reports" description="Generate professional read-only reports from the existing Oversight data." />
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reportCards.map((card) => (
            <button
              key={card.type}
              type="button"
              onClick={() => {
                setReportType(card.type)
                setReport(null)
                setSubject('')
              }}
              className={`rounded-lg border p-5 text-left ${reportType === card.type ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}
            >
              <FileBarChart className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-slate-950">{card.title}</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">{card.description}</p>
              <p className="mt-3 text-[11px] font-semibold text-slate-600">Subject: {card.subject}</p>
            </button>
          ))}
        </section>
        <section className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-950">{selectedCard.title}</h2>
          {selectedCard.subject !== 'None' && (
            <label className="mt-4 block">
              <span className="text-xs font-semibold text-slate-700">{selectedCard.subject} identifier</span>
              {selectedCard.subject === 'Evidence' ? (
                <select
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                >
                  <option value="">Select evidence</option>
                  {evidenceOptions.map((item) => (
                    <option key={item.evidenceId} value={item.evidenceId}>
                      {item.evidenceId}{item.caseId ? ` · ${item.caseId}` : ''}
                    </option>
                  ))}
                </select>
              ) : selectedCard.subject === 'Alert' ? (
                <select
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                >
                  <option value="">Select alert</option>
                  {alertOptions.map((item) => (
                    <option key={item.alertId} value={item.alertId}>{item.alertId}</option>
                  ))}
                </select>
              ) : selectedCard.subject === 'Institution' ? (
                <select
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                >
                  <option value="">Select institution</option>
                  {institutionOptions.map((item) => (
                    <option key={item.institutionId} value={item.institutionId}>
                      {item.institutionName} · {item.institutionId}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                  placeholder={`Enter ${selectedCard.subject.toLowerCase()} ID`}
                />
              )}
            </label>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
          <button type="button" onClick={() => void runReport()} disabled={loading} className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            {loading ? 'Generating report' : 'Generate Report'}
          </button>
        </section>
      </div>
      {report && (
        <section className="mt-6 print:mt-0">
          <div className="mb-4 flex justify-end print:hidden">
            <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print / Save as PDF
            </button>
          </div>
          <PrintableReport
            title={selectedCard.title}
            metadata={(report as { metadata: Record<string, unknown> }).metadata}
          >
            {reportType === 'EVIDENCE_INTEGRITY_AUDIT' && <EvidenceReport envelope={report as never} />}
            {reportType === 'CHAIN_OF_CUSTODY' && <CustodyReport envelope={report as never} />}
            {reportType === 'INCIDENT_INVESTIGATION' && <IncidentReport envelope={report as never} />}
            {reportType === 'INSTITUTION_COMPLIANCE' && <InstitutionReport envelope={report as never} />}
            {reportType === 'BLOCKCHAIN_VERIFICATION' && <BlockchainReport envelope={report as never} />}
            {reportType === 'EXECUTIVE_OVERSIGHT_SUMMARY' && <ExecutiveReport envelope={report as never} />}
          </PrintableReport>
        </section>
      )}
    </div>
  )
}
