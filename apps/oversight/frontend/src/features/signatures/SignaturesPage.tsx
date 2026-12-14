import { Fingerprint, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getSignatureKeys, verifyEvidenceSignatures } from '../../services/signatureService'
import type { EvidenceSignatureResult, PublicKeyRecord, SignatureEventResult } from '../../types/signatures'

function humanize(value: string) {
  return value.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

export function SignaturesPage() {
  const [searchParams] = useSearchParams()
  const [evidenceId, setEvidenceId] = useState(searchParams.get('evidenceId') ?? '')
  const [result, setResult] = useState<EvidenceSignatureResult | null>(null)
  const [keys, setKeys] = useState<PublicKeyRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadKeys = useCallback(async (signal?: AbortSignal) => {
    try {
      setKeys((await getSignatureKeys(signal)).data)
    } catch (requestError: unknown) {
      if (!axios.isCancel(requestError)) setKeys([])
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadKeys(controller.signal)
    return () => controller.abort()
  }, [loadKeys])

  const runVerification = useCallback(async (signal?: AbortSignal) => {
    const selected = evidenceId.trim()
    if (!selected) {
      setError('Enter an evidence ID to run signature verification.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      setResult(await verifyEvidenceSignatures(selected, signal))
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Evidence not found.')
      } else {
        setError('Unable to calculate signature verification results.')
      }
      setResult(null)
    } finally {
      setLoading(false)
    }
  }, [evidenceId])

  useEffect(() => {
    const initial = searchParams.get('evidenceId')
    if (!initial) return
    const controller = new AbortController()
    void runVerification(controller.signal)
    return () => controller.abort()
  }, [runVerification, searchParams])

  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  const eventCard = (event: SignatureEventResult) => (
    <details key={event.eventId} className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <summary className="cursor-pointer">
        <span className="text-sm font-semibold text-slate-900">{event.eventId}</span>
        <span className="ml-2 text-xs text-slate-500">{humanize(event.eventType)}</span>
        <span className="ml-2 text-xs font-semibold text-slate-700">{humanize(event.cryptographicSignatureResult)}</span>
      </summary>
      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
        <div><dt className="text-slate-500">Institution</dt><dd className="mt-1 text-slate-800">{event.institutionId}</dd></div>
        <div><dt className="text-slate-500">Timestamp</dt><dd className="mt-1 text-slate-800">{formatTimestamp(event.timestamp)}</dd></div>
        <div><dt className="text-slate-500">Hash integrity</dt><dd className="mt-1 text-slate-800">{humanize(event.hashIntegrity)}</dd></div>
        <div><dt className="text-slate-500">Key association</dt><dd className="mt-1 text-slate-800">{humanize(event.keyAssociation)}</dd></div>
        <div><dt className="text-slate-500">Key validity</dt><dd className="mt-1 text-slate-800">{humanize(event.keyValidity)}</dd></div>
        <div><dt className="text-slate-500">Overall assessment</dt><dd className="mt-1 text-slate-800">{humanize(event.overallEventAssessment)}</dd></div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Recorded hash</dt>
          <dd className="mt-1 break-all font-mono text-slate-800">{event.recordedHash}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Calculated hash</dt>
          <dd className="mt-1 break-all font-mono text-slate-800">{event.calculatedHash ?? 'Not calculated'}</dd>
        </div>
        <div><dt className="text-slate-500">Signing key</dt><dd className="mt-1 break-all text-slate-800">{event.signingKeyId ?? 'Unknown'}</dd></div>
        <div><dt className="text-slate-500">Public-key fingerprint</dt><dd className="mt-1 break-all font-mono text-slate-800">{event.keyFingerprint ?? 'Unavailable'}</dd></div>
      </dl>
      {event.findings.length > 0 && (
        <div className="mt-3 text-xs text-slate-600">
          {event.findings.map((finding) => <p key={finding.code}><strong>{finding.code}:</strong> {finding.description}</p>)}
        </div>
      )}
    </details>
  )

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="Digital Signatures" description="Independently verify Ed25519 signatures and review institutional public-key records." />
      <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        Cryptographic validity does not establish factual event truth, physical custody or real-world institutional identity.
      </div>
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <label htmlFor="signature-evidence-id" className="block text-xs font-semibold text-slate-700">Evidence ID</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="signature-evidence-id" value={evidenceId} onChange={(event) => setEvidenceId(event.target.value.toUpperCase())} placeholder="EV-001" className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm" />
          </div>
          <button type="button" onClick={() => void runVerification()} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Fingerprint className="h-4 w-4" aria-hidden="true" />}
            {loading ? 'Verifying' : 'Run Verification'}
          </button>
        </div>
      </section>
      {error && (
        <div role="alert" className="mt-6 border border-rose-200 bg-rose-50 px-5 py-4">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          {error !== 'Evidence not found.' && <button type="button" onClick={() => void runVerification()} className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800"><RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry</button>}
        </div>
      )}
      {result && (
        <section className="mt-6 rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-950">Evidence Verification Summary</h2>
            <p className="mt-1 text-xs text-slate-500">{result.evidenceId} · {result.eventsInspected} events · {formatTimestamp(result.verificationTimestamp)}</p>
          </div>
          <div className="grid grid-cols-2 gap-4 px-5 py-5 sm:grid-cols-5">
            {[
              ['Valid', result.validSignatureCount],
              ['Invalid', result.invalidSignatureCount],
              ['Missing', result.missingSignatureCount],
              ['Unknown key', result.unknownKeyCount],
              ['Unavailable', result.unavailableCheckCount],
            ].map(([label, value]) => (
              <div key={String(label)}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>
            ))}
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
            Coverage: {humanize(result.overallSignatureCoverage)}
          </div>
          {result.eventResults.map(eventCard)}
          <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
            {result.limitations.map((limit) => <p key={limit}>{limit}</p>)}
          </div>
        </section>
      )}
      <section className="mt-6 rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">Institutional Public-Key Registry</h2>
        </div>
        {keys.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No public-key records are available.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {keys.map((key) => (
              <div key={key.keyId} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(180px,1fr)_repeat(3,minmax(120px,.6fr))]">
                <div><p className="text-sm font-semibold text-slate-900">{key.institutionName}</p><p className="mt-1 text-xs text-slate-500">{key.keyId} · v{key.keyVersion} · {key.isDemo ? 'Demo key' : 'Stored key'}</p></div>
                <p className="text-xs text-slate-600">{key.algorithm} · {key.storedStatus}</p>
                <p className="break-all font-mono text-[11px] text-slate-600">{key.fingerprint ?? 'Malformed key fingerprint unavailable'}</p>
                <p className="text-xs text-slate-600">From {formatTimestamp(key.validFrom)} · {key.validUntil ? `Until ${formatTimestamp(key.validUntil)}` : 'No expiry recorded'}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      {result && (
        <section className="mt-6 flex flex-wrap gap-3">
          <Link to={`/evidence/${encodeURIComponent(result.evidenceId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Related evidence</Link>
          <Link to={`/custody-audit?evidenceId=${encodeURIComponent(result.evidenceId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Chain of Custody</Link>
          <Link to={`/blockchain?evidenceId=${encodeURIComponent(result.evidenceId)}`} className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Blockchain Monitoring</Link>
        </section>
      )}
    </div>
  )
}
