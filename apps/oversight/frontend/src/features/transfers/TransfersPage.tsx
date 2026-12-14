import { ArrowRight, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getTransferSummary, getTransfers } from '../../services/transferService'
import type { TransferListResponse, TransferSummary } from '../../types/transfers'

function humanize(value: string) {
  return value.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

export function TransfersPage() {
  const [searchParams] = useSearchParams()
  const [summary, setSummary] = useState<TransferSummary | null>(null)
  const [data, setData] = useState<TransferListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRetrieved, setLastRetrieved] = useState<string | null>(null)
  const [search, setSearch] = useState(searchParams.get('evidenceId') ?? '')
  const [status, setStatus] = useState('')
  const [acknowledgement, setAcknowledgement] = useState<'' | 'RECEIVED' | 'MISSING'>('')
  const [page, setPage] = useState(1)

  const filters = useMemo(() => ({
    evidenceId: search.trim() || undefined,
    transferStatus: status || undefined,
    acknowledgement: acknowledgement || undefined,
    page,
    pageSize: 20,
  }), [acknowledgement, page, search, status])

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const [summaryResult, listResult] = await Promise.all([
        getTransferSummary(signal),
        getTransfers(filters, signal),
      ])
      setSummary(summaryResult)
      setData(listResult)
      setLastRetrieved(new Date().toISOString())
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      setSummary(null)
      setData(null)
      setError('Unable to retrieve transfer records from the Oversight API.')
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
      : 'Not recorded'

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Transfer Monitoring"
        description="Review source-reported evidence transfers and acknowledgement status."
        actions={
          <button type="button" onClick={() => void load()} disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        }
      />
      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Transfer states are database-reported records. Receipt and acceptance are not proof of physical possession or cryptographic verification.
      </div>
      {lastRetrieved && <p className="mb-4 text-xs text-slate-500">Last successful retrieval: {formatTimestamp(lastRetrieved)}</p>}
      {loading && <div className="mb-6 border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">Loading transfer records...</div>}
      {error && (
        <div role="alert" className="mb-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          <button type="button" onClick={() => void load()} className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
          </button>
        </div>
      )}
      {summary && data && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Total', summary.total],
              ['Accepted', summary.accepted],
              ['Pending', summary.pending],
              ['Awaiting receipt', summary.awaitingAcknowledgement],
              ['Overdue', summary.overdueAcknowledgements],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
              </div>
            ))}
          </section>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-4">
              <div className="flex flex-col gap-3 lg:flex-row">
                <label className="relative flex-1">
                  <span className="sr-only">Search transfer or evidence</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input value={search} onChange={(event) => { setPage(1); setSearch(event.target.value.toUpperCase()) }}
                    placeholder="Search Transfer ID or Evidence ID" className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm" />
                </label>
                <select aria-label="Transfer status" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value) }} className="h-10 rounded-md border border-slate-300 px-3 text-sm">
                  <option value="">All statuses</option>
                  {['INITIATED','SUBMITTED','AWAITING_RECEIPT','ACCEPTED','REJECTED','FAILED','CANCELLED'].map((item) => <option key={item} value={item}>{humanize(item)}</option>)}
                </select>
                <select aria-label="Acknowledgement availability" value={acknowledgement} onChange={(event) => { setPage(1); setAcknowledgement(event.target.value as '' | 'RECEIVED' | 'MISSING') }} className="h-10 rounded-md border border-slate-300 px-3 text-sm">
                  <option value="">All receipts</option>
                  <option value="RECEIVED">Acknowledgement received</option>
                  <option value="MISSING">Acknowledgement missing</option>
                </select>
              </div>
              <p className="mt-3 text-xs text-slate-500">{data.pagination.totalItems} matching transfer(s) · Overdue period: {data.acknowledgementTimeoutHours} hours</p>
            </div>
            {data.data.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm font-semibold text-slate-800">No matching transfers</p>
                <p className="mt-2 text-xs text-slate-500">Change the search or filters to view recorded transfers.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.data.map((item) => (
                  <article key={item.transferId} className="grid gap-4 px-5 py-5 lg:grid-cols-[minmax(180px,1fr)_repeat(4,minmax(120px,.65fr))_auto] lg:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-950">{item.transferId}</p>
                        {item.isDemo && <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">DEMO</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{item.evidenceId}</p>
                    </div>
                    <div><p className="text-[11px] text-slate-500">Sender</p><p className="mt-1 text-sm font-semibold">{item.sendingInstitution.institutionName}</p></div>
                    <div><p className="text-[11px] text-slate-500">Receiver</p><p className="mt-1 text-sm font-semibold">{item.receivingInstitution.institutionName}</p></div>
                    <div><p className="text-[11px] text-slate-500">Initiated</p><p className="mt-1 text-xs">{formatTimestamp(item.initiationTimestamp)}</p></div>
                    <div>
                      <p className="text-[11px] text-slate-500">Monitoring</p>
                      <p className="mt-1 text-xs font-semibold">{humanize(item.monitoringState)}</p>
                      <p className="mt-1 text-[11px] text-slate-500">Receipt: {item.acknowledgementTimestamp ? formatTimestamp(item.acknowledgementTimestamp) : 'not established'}</p>
                    </div>
                    <Link to={`/transfers/${encodeURIComponent(item.transferId)}`} className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                      View details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
        </>
      )}
    </div>
  )
}
