import { useEffect, useState } from 'react'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getAuditLogs } from '../../services/auditService'

export function AuditLogsPage() {
  const [data, setData] = useState<{ data: Array<Record<string, unknown>> } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getAuditLogs(controller.signal)
      .then(setData)
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) setError('Unable to retrieve audit logs.')
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Oversight Audit Logs" description="Application security-sensitive action history." />
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {data && (
        <section className="rounded-lg border border-slate-200 bg-white">
          {data.data.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No audit records are available.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.data.map((log) => (
                <div key={String(log.id)} className="grid gap-3 px-5 py-4 sm:grid-cols-4">
                  <p className="text-sm font-semibold">{String(log.action)}</p>
                  <p className="text-xs text-slate-600">{String(log.outcome)}</p>
                  <p className="text-xs text-slate-600">{String(log.target ?? 'No target')}</p>
                  <p className="text-xs text-slate-600">{typeof log.timestamp === 'string' ? log.timestamp : ''}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
