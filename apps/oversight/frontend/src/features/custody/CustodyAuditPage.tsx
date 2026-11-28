import {
  ArrowLeft,
  Blocks,
  Fingerprint,
  GitBranch,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getEvidenceDirectory } from '../../services/evidenceService'
import { getCustodyAudit } from '../../services/custodyAuditService'
import type { CustodyAuditResult, DimensionResult } from '../../types/custodyAudit'

const classificationStyles = {
  CONSISTENT: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  INCOMPLETE: 'border-amber-200 bg-amber-50 text-amber-800',
  INCONSISTENT: 'border-rose-200 bg-rose-50 text-rose-800',
  UNABLE_TO_VERIFY: 'border-slate-300 bg-slate-100 text-slate-700',
}

function humanize(value: string) {
  return value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')
}

const dimensionLabels: Array<[keyof CustodyAuditResult['dimensions'], string]> = [
  ['eventSequence', 'Event sequence'],
  ['custodyWorkflow', 'Custody workflow'],
  ['eventHashIntegrity', 'Individual event hashes'],
  ['hashChainIntegrity', 'Hash-chain links'],
  ['custodyInterpretation', 'Recorded and inferred custody'],
  ['signatureVerificationCoverage', 'Signature verification coverage'],
  ['blockchainVerificationCoverage', 'Blockchain verification coverage'],
]

export function CustodyAuditPage() {
  const [searchParams] = useSearchParams()
  const initialEvidenceId = searchParams.get('evidenceId') ?? ''
  const [evidenceId, setEvidenceId] = useState(initialEvidenceId)
  const [audit, setAudit] = useState<CustodyAuditResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Array<{ evidenceId: string; caseId: string | null }>>([])

  const searchEvidence = useCallback(async (signal?: AbortSignal) => {
    if (!evidenceId.trim()) {
      setSuggestions([])
      return
    }
    try {
      const response = await getEvidenceDirectory(
        { search: evidenceId.trim(), page: 1, pageSize: 10 },
        signal,
      )
      setSuggestions(response.data.map((item) => ({
        evidenceId: item.evidenceId,
        caseId: item.caseId,
      })))
    } catch (requestError: unknown) {
      if (!axios.isCancel(requestError)) setSuggestions([])
    }
  }, [evidenceId])

  useEffect(() => {
    const controller = new AbortController()
    void searchEvidence(controller.signal)
    return () => controller.abort()
  }, [searchEvidence])

  const runAudit = useCallback(async (signal?: AbortSignal) => {
    const selected = evidenceId.trim()
    if (!selected) {
      setError('Enter an evidence ID to run an audit.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      setAudit(await getCustodyAudit(selected, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Evidence not found.')
      } else {
        setError('Unable to calculate the custody audit.')
      }
      setAudit(null)
    } finally {
      setLoading(false)
    }
  }, [evidenceId])

  useEffect(() => {
    if (!initialEvidenceId) return
    const controller = new AbortController()
    void runAudit(controller.signal)
    return () => controller.abort()
  }, [initialEvidenceId, runAudit])

  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value))

  const renderDimension = (dimension: DimensionResult) => (
    <div>
      <span className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${classificationStyles[dimension.classification]}`}>
        {humanize(dimension.classification)}
      </span>
      <p className="mt-2 text-xs text-slate-500">
        {dimension.passedChecks} passed · {dimension.failedChecks} failed · {dimension.incompleteChecks} incomplete · {dimension.unavailableChecks} unavailable
      </p>
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Chain of Custody Audit"
        description="Calculate local hash-chain and source-recorded custody consistency for a selected evidence item."
      />

      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Local audit results do not establish custody, signature validity or blockchain confirmation.
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <label className="block text-xs font-semibold text-slate-700" htmlFor="custody-evidence-id">
          Evidence ID
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="custody-evidence-id"
              value={evidenceId}
              onChange={(event) => setEvidenceId(event.target.value.toUpperCase())}
              placeholder="EV-001"
              className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => void runAudit()}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            {loading ? 'Running audit' : 'Run Audit'}
          </button>
        </div>
        {suggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((item) => (
              <button
                type="button"
                key={item.evidenceId}
                onClick={() => setEvidenceId(item.evidenceId)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
              >
                {item.evidenceId}{item.caseId ? ` · ${item.caseId}` : ''}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div role="alert" className="mt-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          {error !== 'Evidence not found.' && (
            <button type="button" onClick={() => void runAudit()} className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}

      {audit && (
        <>
          <section className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Evidence audit</p>
                <h2 className="mt-1 text-xl font-semibold text-slate-950">{audit.evidenceId}</h2>
                <p className="mt-1 text-sm text-slate-600">{audit.caseId ?? 'Case ID unavailable'}</p>
              </div>
              <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-semibold ${classificationStyles[audit.overallClassification]}`}>
                {humanize(audit.overallClassification)}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500">Generated {formatTimestamp(audit.auditGenerationTimestamp)}</p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ['Events', audit.totalEventsInspected],
                ['Passed', audit.passedChecks],
                ['Failed', audit.failedChecks],
                ['Incomplete', audit.incompleteChecks],
                ['Unavailable', audit.unavailableChecks],
              ].map(([label, value]) => (
                <div key={String(label)} className="border-l border-slate-200 pl-3">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {dimensionLabels.map(([key, label]) => (
              <article key={key} className="rounded-lg border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">{label}</h3>
                <div className="mt-3">{renderDimension(audit.dimensions[key])}</div>
              </article>
            ))}
          </section>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-950">Audit Findings</h2>
            </div>
            {audit.findings.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                No local inconsistencies or incomplete findings were produced.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {audit.findings.map((finding) => (
                  <details key={`${finding.code}-${finding.relatedEventId ?? finding.relatedTransferId ?? 'global'}`} className="px-5 py-4">
                    <summary className="cursor-pointer">
                      <span className="text-sm font-semibold text-slate-900">{finding.description}</span>
                      <span className="ml-2 text-xs text-slate-500">{finding.code} · {finding.severity}</span>
                    </summary>
                    <div className="mt-3 grid gap-3 border-l-2 border-slate-200 pl-4 text-xs sm:grid-cols-2">
                      {finding.relatedEventId && <p><strong>Event:</strong> {finding.relatedEventId}</p>}
                      {finding.relatedTransferId && <p><strong>Transfer:</strong> {finding.relatedTransferId}</p>}
                      {finding.expected && <p><strong>Expected:</strong> {finding.expected}</p>}
                      {finding.observed && <p><strong>Observed:</strong> {finding.observed}</p>}
                      <p className="sm:col-span-2"><strong>Explanation:</strong> {finding.explanation}</p>
                      <p className="sm:col-span-2 text-slate-500">{finding.limitations}</p>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-950">Custody Timeline and Hash Results</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {audit.timeline.map((event) => (
                <article key={event.eventId} className="px-5 py-5">
                  <div className="grid gap-3 lg:grid-cols-[minmax(180px,1fr)_repeat(3,minmax(140px,.65fr))]">
                    <div>
                      <p className="text-sm font-semibold text-slate-950">{humanize(event.eventType)}</p>
                      <p className="mt-1 text-xs text-slate-600">{event.institutionName} · Sequence {event.sequenceNumber}</p>
                      <p className="mt-1 text-[11px] text-slate-500">{formatTimestamp(event.timestamp)}</p>
                    </div>
                    <div><p className="text-[11px] text-slate-500">Individual hash</p><p className="mt-1 text-xs font-semibold">{humanize(event.hashResult)}</p></div>
                    <div><p className="text-[11px] text-slate-500">Previous link</p><p className="mt-1 text-xs font-semibold">{humanize(event.previousLinkResult)}</p></div>
                    <div><p className="text-[11px] text-slate-500">Signature / blockchain</p><p className="mt-1 text-xs">{event.signatureReferencePresent ? 'Signature present' : 'No signature record'} · {event.cardanoTransactionReference ? 'Transaction reference' : 'No transaction reference'}</p></div>
                  </div>
                  {event.findings.length > 0 && (
                    <p className="mt-3 text-xs text-rose-700">{event.findings.map((finding) => finding.code).join(' · ')}</p>
                  )}
                </article>
              ))}
            </div>
          </section>

          <section className="mt-6 flex flex-wrap gap-3">
            <Link to={`/evidence/${encodeURIComponent(audit.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Evidence profile
            </Link>
            <Link to={`/signatures?evidenceId=${encodeURIComponent(audit.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              Signatures
            </Link>
            <Link to={`/blockchain?evidenceId=${encodeURIComponent(audit.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <Blocks className="h-4 w-4" aria-hidden="true" />
              Blockchain
            </Link>
            <Link to={`/transfers?evidenceId=${encodeURIComponent(audit.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Transfers
            </Link>
          </section>
        </>
      )}
    </div>
  )
}
