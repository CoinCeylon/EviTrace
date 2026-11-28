import { RefreshCw, Search, ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getAlerts, getAlertSummary, getAlertScanPreview } from '../../services/alertService'
import type { AlertSummary } from '../../types/alerts'

function humanize(value: string) {
  return value.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<{ data: Array<Record<string, unknown>>; pagination: { totalItems: number } } | null>(null)
  const [summary, setSummary] = useState<AlertSummary | null>(null)
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const [directory, summaryResult] = await Promise.all([
        getAlerts(signal),
        getAlertSummary(signal),
      ])
      setAlerts(directory)
      setSummary(summaryResult)
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      setError('Unable to retrieve persisted alerts.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const scanPreview = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setPreview(await getAlertScanPreview())
    } catch {
      setError('Unable to calculate anomaly detection preview.')
    } finally {
      setLoading(false)
    }
  }, [])

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Alerts and Incidents" description="Review persisted Oversight alerts and run read-only anomaly detection previews."
        actions={
          <button type="button" onClick={() => void scanPreview()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
            Scan for Anomalies
          </button>
        }
      />
      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Detection preview is read-only. Persistence is disabled and requires explicit server configuration and confirmation.
      </div>
      {error && <div role="alert" className="mb-6 border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-semibold text-rose-900">{error}</div>}
      {summary && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ['Open', (summary as { open: number }).open],
            ['Resolved', (summary as { resolved: number }).resolved],
            ['Critical', ((summary as { severity: Record<string, number> }).severity.CRITICAL ?? 0)],
            ['High', ((summary as { severity: Record<string, number> }).severity.HIGH ?? 0)],
            ['Under review', ((summary as { status: Record<string, number> }).status.UNDER_REVIEW ?? 0)],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
            </div>
          ))}
        </section>
      )}
      {preview && (
        <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-base font-semibold text-amber-950">Detection Preview</h2>
          <p className="mt-2 text-sm text-amber-900">
            {(preview as { evidenceItemsInspected: number }).evidenceItemsInspected} evidence items inspected · {(preview as { findingsDetected: number }).findingsDetected} findings detected
          </p>
          <div className="mt-3 space-y-2">
            {((preview as { candidateAlerts: Array<Record<string, unknown>> }).candidateAlerts ?? []).map((item) => (
              <div key={String(item.candidateId)} className="rounded-md border border-amber-200 bg-white px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">{String(item.description)}</p>
                <p className="mt-1 text-xs text-slate-500">{humanize(String(item.category))} · {String(item.severity)} · {String(item.evidenceId ?? 'No evidence reference')}</p>
              </div>
            ))}
            {((preview as { candidateAlerts: unknown[] }).candidateAlerts ?? []).length === 0 && (
              <p className="text-xs text-amber-900">No candidate integrity incidents were detected.</p>
            )}
          </div>
        </section>
      )}
      <section className="mt-6 rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">Persisted Alerts</h2>
        </div>
        {alerts?.data.length ? (
          <div className="divide-y divide-slate-100">
            {alerts.data.map((alert) => (
              <div key={String(alert.alertId)} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(220px,1fr)_repeat(3,minmax(100px,.6fr))_auto] sm:items-center">
                <div><p className="text-sm font-semibold text-slate-900">{String(alert.alertId)}</p><p className="mt-1 text-xs text-slate-500">{humanize(String(alert.category))}</p></div>
                <p className="text-xs text-slate-700">{String(alert.severity)}</p>
                <p className="text-xs text-slate-700">{String(alert.evidenceId ?? 'No evidence')}</p>
                <p className="text-xs text-slate-700">{humanize(String(alert.status))}</p>
                <Link to={`/alerts/${encodeURIComponent(String(alert.alertId))}`} className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700">View details</Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-5 py-10 text-center">
            <Search className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm text-slate-600">No persisted alerts.</p>
          </div>
        )}
      </section>
    </div>
  )
}
