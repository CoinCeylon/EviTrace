import { ArrowLeft, Building2, RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import {
  getInstitution,
  getInstitutionActivity,
  type ActivityFilters,
} from '../../services/institutionService'
import type { InstitutionActivityResponse, InstitutionDetail } from '../../types/institutions'

function humanize(value: string) {
  return value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')
}

const statusStyles = {
  ONLINE: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  OFFLINE: 'border-slate-300 bg-slate-100 text-slate-700',
  UNKNOWN: 'border-amber-200 bg-amber-50 text-amber-800',
}

export function InstitutionDetailPage() {
  const { institutionId = '' } = useParams()
  const [detail, setDetail] = useState<InstitutionDetail | null>(null)
  const [activity, setActivity] = useState<InstitutionActivityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [activityLoading, setActivityLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activityError, setActivityError] = useState<string | null>(null)
  const [lastRetrieved, setLastRetrieved] = useState<string | null>(null)
  const [filters, setFilters] = useState<ActivityFilters>({
    page: 1,
    pageSize: 10,
  })

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const response = await getInstitution(institutionId, signal)
      setDetail(response)
      setLastRetrieved(new Date().toISOString())
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Institution not found.')
      } else {
        setError('Unable to retrieve the institutional profile.')
      }
      setDetail(null)
    } finally {
      setLoading(false)
    }
  }, [institutionId])

  const loadActivity = useCallback(async (signal?: AbortSignal) => {
    if (!institutionId) return
    setActivityLoading(true)
    setActivityError(null)
    try {
      setActivity(await getInstitutionActivity(institutionId, filters, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      setActivityError('Unable to retrieve institutional activity.')
      setActivity(null)
    } finally {
      setActivityLoading(false)
    }
  }, [filters, institutionId])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  useEffect(() => {
    const controller = new AbortController()
    void loadActivity(controller.signal)
    return () => controller.abort()
  }, [loadActivity])

  const formatTimestamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
      : 'No timestamp recorded'

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <Link
        to="/institutions"
        className="mb-4 inline-flex h-9 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to institutions
      </Link>

      {loading && (
        <div className="border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-600">
          Loading institution profile...
        </div>
      )}

      {error && (
        <div role="alert" className="border border-rose-200 bg-rose-50 px-5 py-5">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          {error !== 'Institution not found.' && (
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}

      {detail && (
        <>
          <PageHeader
            title={detail.institution.institutionName}
            description={`${detail.institution.institutionId} · ${detail.institution.institutionType} · Database-backed Oversight profile`}
            icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
            actions={
              <button
                type="button"
                onClick={() => {
                  void load()
                  void loadActivity()
                }}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Refresh
              </button>
            }
          />

          {lastRetrieved && (
            <p className="mb-4 text-xs text-slate-500">
              Last successful retrieval: {formatTimestamp(lastRetrieved)}
            </p>
          )}

          <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {detail.limitations.storedStatus}{' '}
            {detail.institution.isDemo && 'This institution record is demonstration data.'}
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,.75fr)]">
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Institution Profile</h2>
              </div>
              <dl className="grid gap-x-6 gap-y-4 px-5 py-5 sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Institution ID</dt><dd className="mt-1 text-sm font-semibold">{detail.institution.institutionId}</dd></div>
                <div><dt className="text-xs text-slate-500">Institution type</dt><dd className="mt-1 text-sm font-semibold">{detail.institution.institutionType}</dd></div>
                <div>
                  <dt className="text-xs text-slate-500">Stored connectivity</dt>
                  <dd className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${statusStyles[detail.institution.storedConnectivityStatus]}`}>
                    {detail.institution.storedConnectivityStatus}
                  </dd>
                </div>
                <div><dt className="text-xs text-slate-500">Last synchronization</dt><dd className="mt-1 text-sm font-semibold">{formatTimestamp(detail.institution.lastSynchronizationTimestamp)}</dd></div>
              </dl>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Evidence and Transfers</h2>
              </div>
              <dl className="grid grid-cols-2 gap-4 px-5 py-5">
                <div><dt className="text-xs text-slate-500">Registered evidence</dt><dd className="mt-1 text-lg font-semibold">{detail.evidenceStatistics.registered}</dd></div>
                <div><dt className="text-xs text-slate-500">Recorded current custodian</dt><dd className="mt-1 text-lg font-semibold">{detail.evidenceStatistics.recordedCurrentCustodian}</dd></div>
                <div><dt className="text-xs text-slate-500">Incoming transfers</dt><dd className="mt-1 text-lg font-semibold">{detail.transferStatistics.incoming}</dd></div>
                <div><dt className="text-xs text-slate-500">Outgoing transfers</dt><dd className="mt-1 text-lg font-semibold">{detail.transferStatistics.outgoing}</dd></div>
                <div><dt className="text-xs text-slate-500">Recorded custody events</dt><dd className="mt-1 text-lg font-semibold">{detail.eventStatistics.recordedCustodyEvents}</dd></div>
                <div><dt className="text-xs text-slate-500">Open alerts</dt><dd className="mt-1 text-lg font-semibold">{detail.alertSummary.openCount}</dd></div>
              </dl>
            </section>
          </div>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-950">Institutional Public Keys</h2>
            </div>
            {detail.publicKeys.length === 0 ? (
              <p className="px-5 py-8 text-sm text-slate-500">No public-key registry records are stored.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {detail.publicKeys.map((key) => (
                  <div key={key.keyId} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(180px,1fr)_repeat(3,minmax(100px,.55fr))] sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{key.keyId}</p>
                      <p className="mt-1 text-xs text-slate-500">{key.isDemo ? 'Fictional demo key' : 'Stored key record'} · Not independently verified</p>
                    </div>
                    <p className="text-xs text-slate-600">{key.algorithm} · v{key.version}</p>
                    <p className="text-xs text-slate-600">Valid from {formatTimestamp(key.validFrom)}</p>
                    <p className="text-xs text-slate-600">{key.validUntil ? `Valid until ${formatTimestamp(key.validUntil)}` : 'No expiry recorded'} · {key.storedStatus}</p>
                  </div>
                ))}
              </div>
            )}
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{detail.limitations.publicKeyVerification}</p>
          </section>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-950">Institutional Activity</h2>
                <p className="mt-1 text-xs text-slate-500">Database-recorded evidence events</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter activity event type"
                  value={filters.eventType ?? ''}
                  onChange={(event) => setFilters((current) => ({ ...current, page: 1, eventType: event.target.value || undefined }))}
                  className="h-9 rounded-md border border-slate-300 px-2 text-xs"
                >
                  <option value="">All event types</option>
                  <option value="EVIDENCE_REGISTRATION">Evidence registration</option>
                  <option value="TRANSFER_INITIATION">Transfer initiation</option>
                  <option value="RECEIPT_ACKNOWLEDGEMENT">Receipt acknowledgement</option>
                  <option value="TRANSFER_REJECTION">Transfer rejection</option>
                  <option value="EXAMINATION_START">Examination start</option>
                  <option value="EXAMINATION_COMPLETION">Examination completion</option>
                  <option value="REPORT_ISSUANCE">Report issuance</option>
                </select>
                <input
                  aria-label="Activity date from"
                  type="date"
                  value={filters.dateFrom ?? ''}
                  onChange={(event) => setFilters((current) => ({ ...current, page: 1, dateFrom: event.target.value ? `${event.target.value}T00:00:00.000Z` : undefined }))}
                  className="h-9 rounded-md border border-slate-300 px-2 text-xs"
                />
                <input
                  aria-label="Activity date to"
                  type="date"
                  value={filters.dateTo ? filters.dateTo.slice(0, 10) : ''}
                  onChange={(event) => setFilters((current) => ({ ...current, page: 1, dateTo: event.target.value ? `${event.target.value}T23:59:59.999Z` : undefined }))}
                  className="h-9 rounded-md border border-slate-300 px-2 text-xs"
                />
              </div>
            </div>

            {activityLoading && <p className="px-5 py-8 text-center text-sm text-slate-500">Loading activity...</p>}
            {activityError && <p role="alert" className="px-5 py-8 text-center text-sm text-rose-700">{activityError}</p>}
            {activity && !activityLoading && (
              activity.data.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-slate-500">No activity matches this institution and filter selection.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activity.data.map((item) => (
                    <div key={item.eventId} className="flex items-start gap-3 px-5 py-4">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{humanize(item.eventType)}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{item.evidenceId} · {item.sourceInstitutionName}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{formatTimestamp(item.timestamp)}{item.isDemo ? ' · Demo event' : ''}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
            {activity && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
                <p className="text-xs text-slate-500">
                  Page {activity.pagination.page} of {Math.max(activity.pagination.totalPages, 1)} · {activity.pagination.totalItems} records
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={activity.pagination.page <= 1}
                    onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
                    className="h-8 rounded-md border border-slate-300 px-2.5 text-xs disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={activity.pagination.page >= activity.pagination.totalPages}
                    onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
                    className="h-8 rounded-md border border-slate-300 px-2.5 text-xs disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
