import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getAlertDetail } from '../../services/alertService'

export function AlertDetailPage() {
  const { alertId = '' } = useParams()
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void getAlertDetail(alertId, controller.signal)
      .then(setDetail)
      .catch((requestError: unknown) => {
        if (axios.isCancel(requestError)) return
        setError(axios.isAxiosError(requestError) && requestError.response?.status === 404
          ? 'Alert not found.'
          : 'Unable to retrieve alert details.')
      })
    return () => controller.abort()
  }, [alertId])

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <Link to="/alerts" className="mb-4 inline-flex h-9 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to alerts
      </Link>
      {error && <div role="alert" className="border border-rose-200 bg-rose-50 px-5 py-5 text-sm font-semibold text-rose-900">{error}</div>}
      {detail && (
        <>
          <PageHeader title={String(detail.alertId)} description={String(detail.description)} />
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Severity</dt><dd className="mt-1 text-sm font-semibold">{String(detail.severity)}</dd></div>
              <div><dt className="text-xs text-slate-500">Status</dt><dd className="mt-1 text-sm font-semibold">{String(detail.status)}</dd></div>
              <div><dt className="text-xs text-slate-500">Evidence</dt><dd className="mt-1 text-sm">{String(detail.evidenceId ?? 'No evidence reference')}</dd></div>
              <div><dt className="text-xs text-slate-500">Institution</dt><dd className="mt-1 text-sm">{String((detail.institution as { name?: string } | null)?.name ?? 'No institution reference')}</dd></div>
            </dl>
            <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">Reviewer controls are unavailable until authenticated authorization is implemented.</p>
          </div>
          <section className="mt-6 flex flex-wrap gap-3">
            {typeof detail.evidenceId === 'string' && (
              <>
                <Link to={`/evidence/${detail.evidenceId}`} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Evidence</Link>
                <Link to={`/custody-audit?evidenceId=${detail.evidenceId}`} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Custody Audit</Link>
                <Link to={`/signatures?evidenceId=${detail.evidenceId}`} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Signatures</Link>
                <Link to={`/transfers?evidenceId=${detail.evidenceId}`} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Transfers</Link>
                <Link to={`/blockchain?evidenceId=${detail.evidenceId}`} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold">Blockchain</Link>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
