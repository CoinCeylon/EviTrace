import {
  AlertTriangle,
  ArrowRight,
  Building2,
  FileCheck2,
  FolderSearch,
  GitBranch,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { StatCard } from '../../components/ui/StatCard'
import { getDashboard } from '../../services/dashboardService'
import type { DashboardResponse } from '../../types/dashboard'

const workflowItems = [
  {
    title: 'Evidence Tracking',
    description: 'Review evidence references and institutional activity.',
    to: '/evidence',
    icon: FolderSearch,
  },
  {
    title: 'Custody Audit',
    description: 'Trace custody events and identify gaps.',
    to: '/custody-audit',
    icon: GitBranch,
  },
  {
    title: 'Verification',
    description: 'Review signatures and blockchain commitments.',
    to: '/signatures',
    icon: ShieldCheck,
  },
]

export function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastRetrieved, setLastRetrieved] = useState<string | null>(null)

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const data = await getDashboard(signal)
      setDashboard(data)
      setLastRetrieved(new Date().toISOString())
    } catch (requestError: unknown) {
      if (typeof requestError === 'object' && requestError !== null && 'code' in requestError) {
        if ((requestError as { code?: string }).code === 'ERR_CANCELED') return
      }
      setDashboard(null)
      setError('Unable to retrieve dashboard data from the Oversight API.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard])

  const formatTimestamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(value))
      : 'No timestamp recorded'

  const institutionStatusClasses = {
    ONLINE: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    OFFLINE: 'border-slate-300 bg-slate-100 text-slate-700',
    UNKNOWN: 'border-amber-200 bg-amber-50 text-amber-800',
  }

  const eventIcon = (eventType: string) => {
    if (eventType.includes('TRANSFER')) return ArrowRight
    if (eventType.includes('EXAMINATION')) return ShieldCheck
    if (eventType.includes('REPORT')) return FileCheck2
    if (eventType.includes('REGISTRATION')) return FolderSearch
    return GitBranch
  }

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Oversight Dashboard"
        description="Independent monitoring, verification and auditing across participating institutions."
        actions={
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <span className="font-semibold">Development / Demo:</span>{' '}
        Database-backed demonstration data only. Institution connectivity and verification states are not live measurements.
      </div>

      {lastRetrieved && (
        <p className="mb-4 text-xs text-slate-500">
          Last successful retrieval: {formatTimestamp(lastRetrieved)}
        </p>
      )}

      {loading && (
        <div className="mb-6 border border-slate-200 bg-white px-5 py-8 text-center text-sm text-slate-600">
          Loading database-backed dashboard data...
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          <p className="mt-1 text-xs text-rose-700">
            No fallback statistics are shown. Verify the backend and database connection.
          </p>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {dashboard && (
        <>

      <section aria-label="Oversight summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Institutions"
          value={String(dashboard.statistics.institutions)}
          description="Stored institution records"
          icon={Building2}
        />
        <StatCard
          label="Evidence Items"
          value={String(dashboard.statistics.evidenceItems)}
          description="Tracked evidence index records"
          icon={FolderSearch}
        />
        <StatCard
          label="Verification Checks"
          value={String(
            dashboard.statistics.verificationChecks.blockchain.total +
              dashboard.statistics.verificationChecks.signatures.total,
          )}
          description="Blockchain and signature records; not successful verifications"
          icon={ShieldCheck}
        />
        <StatCard
          label="Open Alerts"
          value={String(dashboard.statistics.openAlerts)}
          description={dashboard.alerts.noAlertsDetectionNotice}
          icon={AlertTriangle}
        />
      </section>

      <section className="mt-4 grid gap-3 border-y border-slate-200 py-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Completed Transfers', dashboard.statistics.completedTransfers],
          ['Pending Transfers', dashboard.statistics.pendingTransfers],
          ['Ongoing Examinations', dashboard.statistics.ongoingExaminations],
          ['Issued Report Events', dashboard.statistics.issuedReportEvents],
        ].map(([label, value]) => (
          <div key={String(label)}>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.65fr)]">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-950">Institution Overview</h2>
              <p className="mt-1 text-xs text-slate-500">Participating oversight institutions</p>
            </div>
            <Link
              to="/institutions"
              className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-800"
            >
              View all
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {dashboard.institutions.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                No institution records are currently in the database.
              </div>
            ) : dashboard.institutions.map((institution) => (
              <Link
                key={institution.institutionId}
                to="/institutions"
                className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-slate-50"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
                  <Building2 className="h-[18px] w-[18px]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{institution.institutionName}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${institutionStatusClasses[institution.connectivityStatus]}`}>
                      {institution.connectivityStatus}
                    </span>
                    {institution.isDemo && (
                      <span className="text-[11px] text-slate-500">Demo record</span>
                    )}
                  </div>
                </div>
                <ArrowRight className="ml-auto h-4 w-4 text-slate-400" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-950">Recent Activity</h2>
            <p className="mt-1 text-xs text-slate-500">Latest oversight events</p>
          </div>
          {dashboard.recentActivity.length === 0 ? (
            <div className="flex min-h-56 items-center justify-center px-5 py-8 text-center">
              <div>
                <p className="text-sm font-medium text-slate-700">No recorded evidence events</p>
                <p className="mt-2 max-w-xs text-xs leading-5 text-slate-500">
                  The database contains no evidence events to display.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dashboard.recentActivity.map((activity) => {
                const ActivityIcon = eventIcon(activity.eventType)
                const eventLabel = activity.eventType
                  .split('_')
                  .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
                  .join(' ')
                return (
                  <div key={activity.eventId} className="flex gap-3 px-5 py-4">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
                      <ActivityIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{eventLabel}</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {activity.institutionName} · {activity.evidenceId}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatTimestamp(activity.timestamp)}
                        {activity.isDemo ? ' · Demo event' : ''}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <section className="mt-6" aria-labelledby="workflow-heading">
        <div className="mb-3">
          <h2 id="workflow-heading" className="text-base font-semibold text-slate-950">
            Evidence Oversight Workflow
          </h2>
          <p className="mt-1 text-xs text-slate-500">Navigate the oversight modules</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {workflowItems.map((item) => {
            const Icon = item.icon
            return (
              <Link
                key={item.to}
                to={item.to}
                className="group rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/30"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 group-hover:border-blue-200 group-hover:text-blue-700">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-blue-700" aria-hidden="true" />
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-500">{item.description}</p>
              </Link>
            )
          })}
        </div>
      </section>
        </>
      )}
    </div>
  )
}
