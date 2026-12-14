import {
  Building2,
  RefreshCw,
  Search,
  ArrowRight,
  CircleAlert,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/ui/StatCard'
import { getInstitutions } from '../../services/institutionService'
import type { InstitutionListItem, InstitutionListResponse } from '../../types/institutions'

const statusStyles = {
  ONLINE: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  OFFLINE: 'border-slate-300 bg-slate-100 text-slate-700',
  UNKNOWN: 'border-amber-200 bg-amber-50 text-amber-800',
}

export function InstitutionsPage() {
  const [data, setData] = useState<InstitutionListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRetrieved, setLastRetrieved] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'POLICE' | 'GAD'>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE' | 'UNKNOWN'>('ALL')

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const response = await getInstitutions(signal)
      setData(response)
      setLastRetrieved(new Date().toISOString())
    } catch (requestError: unknown) {
      if (typeof requestError === 'object' && requestError !== null && 'code' in requestError &&
        (requestError as { code?: string }).code === 'ERR_CANCELED') return
      setData(null)
      setError('Unable to retrieve institution records from the Oversight API.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const institutions = data?.institutions ?? []
  const filtered = useMemo(() => institutions.filter((institution) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      institution.institutionName.toLowerCase().includes(query) ||
      institution.institutionId.toLowerCase().includes(query)
    return matchesSearch &&
      (typeFilter === 'ALL' || institution.institutionType === typeFilter) &&
      (statusFilter === 'ALL' || institution.storedConnectivityStatus === statusFilter)
  }), [institutions, search, statusFilter, typeFilter])

  const counts = {
    online: institutions.filter((item) => item.storedConnectivityStatus === 'ONLINE').length,
    offline: institutions.filter((item) => item.storedConnectivityStatus === 'OFFLINE').length,
    unknown: institutions.filter((item) => item.storedConnectivityStatus === 'UNKNOWN').length,
  }

  const formatTimestamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
      : 'No timestamp recorded'

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Institution Monitoring"
        description="Review stored oversight profiles for Police A, Police B and GAD."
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
        <span className="font-semibold">Stored status only:</span>{' '}
        These records are not live institutional health measurements.
      </div>

      {lastRetrieved && (
        <p className="mb-4 text-xs text-slate-500">
          Last successful retrieval: {formatTimestamp(lastRetrieved)}
        </p>
      )}

      {loading && (
        <div className="mb-6 border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">
          Loading institution records...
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
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Institution summary">
            <StatCard label="Registered Institutions" value={String(institutions.length)} description="Stored Oversight institution records" icon={Building2} />
            <StatCard label="Stored Online" value={String(counts.online)} description="Database status: ONLINE" icon={Building2} />
            <StatCard label="Stored Offline" value={String(counts.offline)} description="Database status: OFFLINE" icon={Building2} />
            <StatCard label="Stored Unknown" value={String(counts.unknown)} description="Database status: UNKNOWN" icon={CircleAlert} />
          </section>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-4">
              <div className="flex flex-col gap-3 lg:flex-row">
                <label className="relative flex-1">
                  <span className="sr-only">Search institutions</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by name or institution ID"
                    className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  <span className="sr-only">Institution type</span>
                  <select
                    value={typeFilter}
                    onChange={(event) => setTypeFilter(event.target.value as 'ALL' | 'POLICE' | 'GAD')}
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="ALL">All types</option>
                    <option value="POLICE">Police</option>
                    <option value="GAD">GAD</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">
                  <span className="sr-only">Stored status</span>
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value as 'ALL' | 'ONLINE' | 'OFFLINE' | 'UNKNOWN')}
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="ALL">All statuses</option>
                    <option value="UNKNOWN">Unknown</option>
                    <option value="ONLINE">Online</option>
                    <option value="OFFLINE">Offline</option>
                  </select>
                </label>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm font-semibold text-slate-800">No matching institutions</p>
                <p className="mt-2 text-xs text-slate-500">Change the search or filters to view stored records.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filtered.map((institution: InstitutionListItem) => (
                  <article key={institution.institutionId} className="grid gap-4 px-5 py-5 lg:grid-cols-[minmax(220px,1fr)_repeat(4,minmax(100px,.55fr))_auto] lg:items-center">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-950">{institution.institutionName}</p>
                        {institution.isDemo && <span className="shrink-0 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">DEMO</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{institution.institutionId} · {institution.institutionType}</p>
                      <span className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusStyles[institution.storedConnectivityStatus]}`}>
                        Stored: {institution.storedConnectivityStatus}
                      </span>
                    </div>
                    <div><p className="text-[11px] text-slate-500">Registered evidence</p><p className="mt-1 text-sm font-semibold">{institution.registeredEvidenceCount}</p></div>
                    <div><p className="text-[11px] text-slate-500">Custody events</p><p className="mt-1 text-sm font-semibold">{institution.custodyEventCount}</p></div>
                    <div><p className="text-[11px] text-slate-500">Incoming / outgoing</p><p className="mt-1 text-sm font-semibold">{institution.incomingTransferCount} / {institution.outgoingTransferCount}</p></div>
                    <div><p className="text-[11px] text-slate-500">Open alerts</p><p className="mt-1 text-sm font-semibold">{institution.openAlertCount}</p></div>
                    <Link
                      to={`/institutions/${encodeURIComponent(institution.institutionId)}`}
                      className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      View details
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
