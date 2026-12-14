import { ArrowRight, FolderSearch, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getEvidenceDirectory, type EvidenceFilters } from '../../services/evidenceService'
import type { EvidenceListResponse } from '../../types/evidence'

const workflowStyles: Record<string, string> = {
  REGISTERED: 'border-slate-300 bg-slate-100 text-slate-700',
  IN_TRANSIT: 'border-blue-200 bg-blue-50 text-blue-800',
  AWAITING_RECEIPT: 'border-amber-200 bg-amber-50 text-amber-800',
  RECEIVED: 'border-sky-200 bg-sky-50 text-sky-800',
  UNDER_EXAMINATION: 'border-violet-200 bg-violet-50 text-violet-800',
  EXAMINATION_COMPLETE: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  REPORTED: 'border-slate-300 bg-slate-100 text-slate-700',
  STATUS_UNKNOWN: 'border-slate-300 bg-slate-100 text-slate-700',
}

function humanize(value: string) {
  return value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')
}

export function EvidencePage() {
  const [data, setData] = useState<EvidenceListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRetrieved, setLastRetrieved] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [evidenceType, setEvidenceType] = useState('')
  const [workflowStatus, setWorkflowStatus] = useState('')
  const [page, setPage] = useState(1)

  const filters: EvidenceFilters = useMemo(() => ({
    search: search.trim() || undefined,
    evidenceType: evidenceType || undefined,
    workflowStatus: workflowStatus || undefined,
    page,
    pageSize: 20,
  }), [evidenceType, page, search, workflowStatus])

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const response = await getEvidenceDirectory(filters, signal)
      setData(response)
      setLastRetrieved(new Date().toISOString())
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      setData(null)
      setError('Unable to retrieve evidence records from the Oversight API.')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const formatTimestamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
      : 'No timestamp recorded'

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Evidence Tracking"
        description="Read-only tracking of institutional evidence projections and source-recorded activity."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <span className="font-semibold">Fictional demonstration data:</span>{' '}
        Statuses are source-reported records, not independently validated custody or verification results.
      </div>

      {lastRetrieved && (
        <p className="mb-4 text-xs text-slate-500">
          Last successful retrieval: {formatTimestamp(lastRetrieved)}
        </p>
      )}

      {loading && (
        <div className="mb-6 border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">
          Loading evidence records...
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {data && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-4">
            <div className="flex flex-col gap-3 lg:flex-row">
              <label className="relative flex-1">
                <span className="sr-only">Search evidence</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  value={search}
                  onChange={(event) => {
                    setPage(1)
                    setSearch(event.target.value)
                  }}
                  placeholder="Search evidence ID, case ID or institution"
                  className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm"
                />
              </label>
              <input
                aria-label="Evidence type"
                value={evidenceType}
                onChange={(event) => {
                  setPage(1)
                  setEvidenceType(event.target.value)
                }}
                placeholder="Evidence type"
                className="h-10 rounded-md border border-slate-300 px-3 text-sm lg:w-44"
              />
              <select
                aria-label="Workflow status"
                value={workflowStatus}
                onChange={(event) => {
                  setPage(1)
                  setWorkflowStatus(event.target.value)
                }}
                className="h-10 rounded-md border border-slate-300 px-3 text-sm"
              >
                <option value="">All workflow statuses</option>
                <option value="REGISTERED">Registered</option>
                <option value="IN_TRANSIT">In transit</option>
                <option value="AWAITING_RECEIPT">Awaiting receipt</option>
                <option value="RECEIVED">Received</option>
                <option value="UNDER_EXAMINATION">Under examination</option>
                <option value="EXAMINATION_COMPLETE">Examination complete</option>
                <option value="REPORTED">Reported</option>
                <option value="STATUS_UNKNOWN">Status unknown</option>
              </select>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {data.pagination.totalItems} matching record{data.pagination.totalItems === 1 ? '' : 's'}
            </p>
          </div>

          {data.data.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <FolderSearch className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-slate-800">No matching evidence records</p>
              <p className="mt-2 text-xs text-slate-500">Change the search or filters to view tracked evidence.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.data.map((item) => (
                <article key={item.evidenceId} className="grid gap-4 px-5 py-5 lg:grid-cols-[minmax(220px,1.1fr)_repeat(3,minmax(120px,.7fr))_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-950">{item.evidenceId}</p>
                      {item.isDemo && <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">DEMO</span>}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{item.caseId ?? 'Case ID unavailable'} · {item.evidenceType ?? 'Evidence type unavailable'}</p>
                  </div>
                  <div><p className="text-[11px] text-slate-500">Registered by</p><p className="mt-1 text-sm font-semibold">{item.registeringInstitution.institutionName}</p></div>
                  <div><p className="text-[11px] text-slate-500">Recorded custodian</p><p className="mt-1 text-sm font-semibold">{item.recordedCurrentCustodian?.institutionName ?? 'Not recorded'}</p></div>
                  <div>
                    <p className="text-[11px] text-slate-500">Source workflow</p>
                    <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${workflowStyles[item.sourceReportedWorkflowStatus] ?? workflowStyles.STATUS_UNKNOWN}`}>
                      {humanize(item.sourceReportedWorkflowStatus)}
                    </span>
                  </div>
                  <Link
                    to={`/evidence/${encodeURIComponent(item.evidenceId)}`}
                    className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View details
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
          )}

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
              <p className="text-xs text-slate-500">Page {data.pagination.page} of {data.pagination.totalPages}</p>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="h-8 rounded-md border border-slate-300 px-2.5 text-xs disabled:opacity-50">Previous</button>
                <button type="button" disabled={page >= data.pagination.totalPages} onClick={() => setPage((value) => value + 1)} className="h-8 rounded-md border border-slate-300 px-2.5 text-xs disabled:opacity-50">Next</button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
