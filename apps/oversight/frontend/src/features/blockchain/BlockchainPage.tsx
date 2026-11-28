import { Blocks, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import {
  getBlockchainStatus,
  getBlockchainTransactions,
  verifyEvidenceBlockchain,
} from '../../services/blockchainService'
import type { BlockchainStatus, EvidenceBlockchainResult } from '../../types/blockchain'

function humanize(value: string) {
  return value.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

export function BlockchainPage() {
  const [searchParams] = useSearchParams()
  const [evidenceId, setEvidenceId] = useState(searchParams.get('evidenceId') ?? '')
  const [status, setStatus] = useState<BlockchainStatus | null>(null)
  const [result, setResult] = useState<EvidenceBlockchainResult | null>(null)
  const [transactions, setTransactions] = useState<{ data: Array<{ eventId: string; evidenceId: string; institutionName: string; transactionReference: string | null }> } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      const [statusResult, transactionResult] = await Promise.all([
        getBlockchainStatus(signal),
        getBlockchainTransactions(signal),
      ])
      setStatus(statusResult)
      setTransactions(transactionResult)
    } catch (requestError: unknown) {
      if (!axios.isCancel(requestError)) setError('Unable to retrieve local blockchain status.')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadStatus(controller.signal)
    return () => controller.abort()
  }, [loadStatus])

  const runVerification = useCallback(async (signal?: AbortSignal) => {
    const selected = evidenceId.trim()
    if (!selected) {
      setError('Enter an evidence ID to run blockchain verification.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      setResult(await verifyEvidenceBlockchain(selected, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Evidence not found.')
      } else {
        setError('Unable to calculate blockchain verification results.')
      }
      setResult(null)
    } finally {
      setLoading(false)
    }
  }, [evidenceId])

  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Blockchain Monitoring"
        description="Review Cardano network readiness and independently calculated evidence commitment status."
      />
      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Live Cardano commitment verification remains unavailable until the EviTrace commitment protocol and provider credentials are finalized.
      </div>
      {error && (
        <div role="alert" className="mb-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
        </div>
      )}
      {status && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Network', status.configuredNetwork.toUpperCase()],
            ['Provider', status.providerConnectivity],
            ['Commitment protocol', status.commitmentProtocolAvailability],
            ['Integration readiness', humanize(status.integrationReadiness)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-2 text-sm font-semibold text-slate-900">{value}</p>
            </div>
          ))}
        </section>
      )}
      <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
        <label htmlFor="blockchain-evidence-id" className="block text-xs font-semibold text-slate-700">Evidence ID</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="blockchain-evidence-id" value={evidenceId} onChange={(event) => setEvidenceId(event.target.value.toUpperCase())} placeholder="EV-001" className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm" />
          </div>
          <button type="button" onClick={() => void runVerification()} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Blocks className="h-4 w-4" aria-hidden="true" />}
            {loading ? 'Checking' : 'Run Blockchain Verification'}
          </button>
        </div>
      </section>
      {result && (
        <section className="mt-6 rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-950">Evidence Blockchain Result</h2>
            <p className="mt-1 text-xs text-slate-500">{result.evidenceId} · {formatTimestamp(result.verificationTimestamp)}</p>
          </div>
          <div className="grid grid-cols-2 gap-4 px-5 py-5 sm:grid-cols-5">
            {[
              ['Events', result.eventsInspected],
              ['With references', result.eventsWithTransactionReferences],
              ['Verified', result.verifiedCommitmentCount],
              ['Mismatches', result.mismatchCount],
              ['Unavailable', result.unavailableCount],
            ].map(([label, value]) => (
              <div key={String(label)}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {result.perEventResults.map((event) => (
              <details key={event.eventId} className="px-5 py-4">
                <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                  {event.eventId} · {humanize(event.overallAssessment)}
                </summary>
                <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                  <div><dt className="text-slate-500">Local hash</dt><dd className="mt-1">{humanize(event.localHashIntegrity)}</dd></div>
                  <div><dt className="text-slate-500">Transaction lookup</dt><dd className="mt-1">{humanize(event.transactionLookup)}</dd></div>
                  <div><dt className="text-slate-500">Commitment</dt><dd className="mt-1">{humanize(event.commitmentComparison)}</dd></div>
                  <div><dt className="text-slate-500">Confirmation</dt><dd className="mt-1">{humanize(event.confirmationStatus)}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-slate-500">Transaction reference</dt><dd className="mt-1 break-all font-mono">{event.recordedTransactionReference ?? 'Not recorded'}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-slate-500">Recorded hash</dt><dd className="mt-1 break-all font-mono">{event.recordedHash}</dd></div>
                </dl>
              </details>
            ))}
          </div>
        </section>
      )}
      <section className="mt-6 rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">Recorded Transaction References</h2>
        </div>
        {transactions?.data.length ? (
          <div className="divide-y divide-slate-100">
            {transactions.data.map((event) => (
              <div key={event.eventId} className="px-5 py-4">
                <p className="text-sm font-semibold">{event.eventId} · {event.evidenceId}</p>
                <p className="mt-1 break-all font-mono text-xs text-slate-500">{event.transactionReference ?? 'No transaction reference recorded'}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No transaction references are currently recorded.</p>
        )}
      </section>
    </div>
  )
}
