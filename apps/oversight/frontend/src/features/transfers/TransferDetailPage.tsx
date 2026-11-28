import { ArrowLeft, RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getTransferDetail } from '../../services/transferService'

interface TransferDetail {
  transferId: string
  evidenceId: string
  sendingInstitution: { institutionId: string; institutionName: string }
  receivingInstitution: { institutionId: string; institutionName: string }
  sourceReportedStatus: string
  initiationTimestamp: string
  acknowledgementTimestamp: string | null
  acknowledgementTimeoutHours: number
  monitoringState: string
  expectedReceipt: string
  observedReceipt: string
  findings: Array<{ code: string; severity: string; description: string; relatedEventId?: string; expected: string; observed: string; limitations: string }>
  relatedCustodyFindings: Array<{ code: string; description: string; explanation: string }>
  transferTimeline: Array<{ eventId: string; eventType: string; institutionName: string; timestamp: string; sequenceNumber: number; signaturePresent: boolean; cardanoTransactionReference: string | null }>
  verificationAvailability: { signatureRecordCount: number; blockchainRecordCount: number; independentSignatureVerificationPerformed: boolean; independentBlockchainVerificationPerformed: boolean }
  dataProvenance: { source: string; sourceReferences: unknown; isDemo: boolean }
  limitations: string[]
}

function humanize(value: string) {
  return value.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

export function TransferDetailPage() {
  const { transferId = '' } = useParams()
  const [detail, setDetail] = useState<TransferDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      setDetail(await getTransferDetail(transferId, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Transfer not found.')
      } else {
        setError('Unable to retrieve transfer details.')
      }
      setDetail(null)
    } finally {
      setLoading(false)
    }
  }, [transferId])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <Link to="/transfers" className="mb-4 inline-flex h-9 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to transfers
      </Link>
      {loading && <div className="border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-600">Loading transfer profile...</div>}
      {error && (
        <div role="alert" className="border border-rose-200 bg-rose-50 px-5 py-5">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          {error !== 'Transfer not found.' && (
            <button type="button" onClick={() => void load()} className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800">
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
            </button>
          )}
        </div>
      )}
      {detail && (
        <>
          <PageHeader title={`Transfer ${detail.transferId}`} description={`${detail.evidenceId} · source-reported transfer profile`}
            actions={<button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"><RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh</button>} />
          <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Source-reported status does not establish physical receipt, signature validity or blockchain confirmation.
          </div>
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-950">Transfer Profile</h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Evidence</dt><dd className="mt-1 text-sm font-semibold">{detail.evidenceId}</dd></div>
                <div><dt className="text-xs text-slate-500">Source status</dt><dd className="mt-1 text-sm font-semibold">{humanize(detail.sourceReportedStatus)}</dd></div>
                <div><dt className="text-xs text-slate-500">Sender</dt><dd className="mt-1 text-sm font-semibold">{detail.sendingInstitution.institutionName}</dd></div>
                <div><dt className="text-xs text-slate-500">Receiver</dt><dd className="mt-1 text-sm font-semibold">{detail.receivingInstitution.institutionName}</dd></div>
                <div><dt className="text-xs text-slate-500">Initiation</dt><dd className="mt-1 text-sm">{formatTimestamp(detail.initiationTimestamp)}</dd></div>
                <div><dt className="text-xs text-slate-500">Acknowledgement</dt><dd className="mt-1 text-sm">{detail.acknowledgementTimestamp ? formatTimestamp(detail.acknowledgementTimestamp) : 'Not established'}</dd></div>
              </dl>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-base font-semibold text-slate-950">Monitoring State</h2>
              <p className="mt-3 text-lg font-semibold">{humanize(detail.monitoringState)}</p>
              <p className="mt-2 text-xs text-slate-500">Configured acknowledgement period: {detail.acknowledgementTimeoutHours} hours</p>
              <p className="mt-2 text-xs text-slate-600"><strong>Expected:</strong> {detail.expectedReceipt}</p>
              <p className="mt-1 text-xs text-slate-600"><strong>Observed:</strong> {detail.observedReceipt}</p>
            </div>
          </section>
          <section className="mt-6 rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4"><h2 className="text-base font-semibold text-slate-950">Transfer Timeline</h2></div>
            {detail.transferTimeline.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">No linked transfer events are recorded.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {detail.transferTimeline.map((event) => (
                  <div key={event.eventId} className="px-5 py-4">
                    <p className="text-sm font-semibold text-slate-900">{humanize(event.eventType)}</p>
                    <p className="mt-1 text-xs text-slate-600">{event.institutionName} · Sequence {event.sequenceNumber}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{formatTimestamp(event.timestamp)} · {event.signaturePresent ? 'Signature record present' : 'No signature record'} · {event.cardanoTransactionReference ? 'Cardano reference present' : 'No Cardano reference'}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="mt-6 rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4"><h2 className="text-base font-semibold text-slate-950">Consistency Findings</h2></div>
            {detail.findings.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">No local transfer inconsistencies were detected.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {detail.findings.map((finding) => (
                  <details key={finding.code} className="px-5 py-4">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-900">{finding.description}</summary>
                    <div className="mt-3 text-xs text-slate-600">
                      <p><strong>Code:</strong> {finding.code} · {finding.severity}</p>
                      {finding.relatedEventId && <p className="mt-1"><strong>Event:</strong> {finding.relatedEventId}</p>}
                      <p className="mt-1"><strong>Expected:</strong> {finding.expected}</p>
                      <p className="mt-1"><strong>Observed:</strong> {finding.observed}</p>
                      <p className="mt-2 text-slate-500">{finding.limitations}</p>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>
          <section className="mt-6 flex flex-wrap gap-3">
            <Link to={`/evidence/${encodeURIComponent(detail.evidenceId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Related evidence</Link>
            <Link to={`/custody-audit?evidenceId=${encodeURIComponent(detail.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> Custody audit</Link>
            <Link to={`/institutions/${encodeURIComponent(detail.sendingInstitution.institutionId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Sending institution</Link>
            <Link to={`/institutions/${encodeURIComponent(detail.receivingInstitution.institutionId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Receiving institution</Link>
          </section>
        </>
      )}
    </div>
  )
}
