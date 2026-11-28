import {
  ArrowLeft,
  Blocks,
  Fingerprint,
  GitBranch,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import { EvidenceTimeline } from '../../components/evidence/EvidenceTimeline'
import { PageHeader } from '../../components/layout/PageHeader'
import {
  getEvidenceProfile,
  getEvidenceTimeline,
} from '../../services/evidenceService'
import type { EvidenceProfile, EvidenceTimelineResponse } from '../../types/evidence'

function humanize(value: string) {
  return value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')
}

export function EvidenceDetailPage() {
  const { evidenceId = '' } = useParams()
  const [profile, setProfile] = useState<EvidenceProfile | null>(null)
  const [timeline, setTimeline] = useState<EvidenceTimelineResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const [profileResult, timelineResult] = await Promise.all([
        getEvidenceProfile(evidenceId, signal),
        getEvidenceTimeline(evidenceId, signal),
      ])
      setProfile(profileResult)
      setTimeline(timelineResult)
    } catch (requestError: unknown) {
      if (axios.isCancel(requestError)) return
      if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
        setError('Evidence not found.')
      } else {
        setError('Unable to retrieve the evidence profile and timeline.')
      }
      setProfile(null)
      setTimeline(null)
    } finally {
      setLoading(false)
    }
  }, [evidenceId])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const formatTimestamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
      : 'No timestamp recorded'

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <Link
        to="/evidence"
        className="mb-4 inline-flex h-9 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to evidence
      </Link>

      {loading && (
        <div className="border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-600">
          Loading evidence profile and recorded timeline...
        </div>
      )}

      {error && (
        <div role="alert" className="border border-rose-200 bg-rose-50 px-5 py-5">
          <p className="text-sm font-semibold text-rose-900">{error}</p>
          {error !== 'Evidence not found.' && (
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

      {profile && timeline && (
        <>
          <PageHeader
            title={`Evidence ${profile.evidenceId}`}
            description={`${profile.caseId ?? 'Case ID unavailable'} · Source-recorded evidence profile`}
            actions={
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Refresh
              </button>
            }
          />

          <div className="mb-6 border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {profile.dataProvenance.isDemo ? 'Fictional demonstration record. ' : ''}
            Recorded custody, signature presence and hashes are source data only until independent verification is implemented.
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,.75fr)]">
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Evidence Profile</h2>
              </div>
              <dl className="grid gap-x-6 gap-y-4 px-5 py-5 sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">Evidence ID</dt><dd className="mt-1 text-sm font-semibold">{profile.evidenceId}</dd></div>
                <div><dt className="text-xs text-slate-500">Case ID</dt><dd className="mt-1 text-sm font-semibold">{profile.caseId ?? 'Not recorded'}</dd></div>
                <div><dt className="text-xs text-slate-500">Evidence type</dt><dd className="mt-1 text-sm font-semibold">{profile.evidenceType ?? 'Not recorded'}</dd></div>
                <div><dt className="text-xs text-slate-500">Registered by</dt><dd className="mt-1 text-sm font-semibold">{profile.registeringInstitution.institutionName}</dd></div>
                <div><dt className="text-xs text-slate-500">Recorded current custodian</dt><dd className="mt-1 text-sm font-semibold">{profile.recordedCurrentCustodian?.institutionName ?? 'Not recorded'}</dd></div>
                <div><dt className="text-xs text-slate-500">Source workflow status</dt><dd className="mt-1 text-sm font-semibold">{humanize(profile.sourceReportedWorkflowStatus)}</dd></div>
                <div><dt className="text-xs text-slate-500">Registration</dt><dd className="mt-1 text-sm font-semibold">{formatTimestamp(profile.registrationTimestamp)}</dd></div>
                <div><dt className="text-xs text-slate-500">Latest recorded activity</dt><dd className="mt-1 text-sm font-semibold">{profile.latestRecordedActivity ? formatTimestamp(profile.latestRecordedActivity.timestamp) : 'No activity recorded'}</dd></div>
              </dl>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Verification Status Summary</h2>
              </div>
              <dl className="grid grid-cols-2 gap-4 px-5 py-5">
                <div><dt className="text-xs text-slate-500">Recorded events</dt><dd className="mt-1 text-lg font-semibold">{profile.eventCount}</dd></div>
                <div><dt className="text-xs text-slate-500">Recorded transfers</dt><dd className="mt-1 text-lg font-semibold">{profile.transferCount}</dd></div>
                <div><dt className="text-xs text-slate-500">Signature records</dt><dd className="mt-1 text-lg font-semibold">{profile.verificationSummaries.signatureRecordCount}</dd></div>
                <div><dt className="text-xs text-slate-500">Blockchain records</dt><dd className="mt-1 text-lg font-semibold">{profile.verificationSummaries.blockchainRecordCount}</dd></div>
              </dl>
              <p className="border-t border-slate-100 px-5 py-3 text-xs leading-5 text-slate-500">
                Independent verification has not been performed. Successful verification count: {profile.verificationSummaries.successfulVerificationCount}.
              </p>
            </section>
          </div>

          <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-950">Recorded Movement Timeline</h2>
              <p className="mt-1 text-xs text-slate-500">{timeline.limitations.sequenceValidation}</p>
            </div>
            <EvidenceTimeline items={timeline.timeline} />
          </section>

          <section className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Related Transfers</h2>
              </div>
              {profile.relatedTransfers.length === 0 ? (
                <p className="px-5 py-8 text-sm text-slate-500">No transfer records are stored.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {profile.relatedTransfers.map((transfer) => (
                    <div key={transfer.transferId} className="px-5 py-4">
                      <p className="text-sm font-semibold text-slate-900">{transfer.transferId}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {transfer.sendingInstitution.institutionName} to {transfer.receivingInstitution.institutionName}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Source status: {humanize(transfer.transferStatus)}
                        {' · '}
                        Receipt: {transfer.receiptRecorded ? 'recorded' : 'not established'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-950">Examinations and Reports</h2>
              </div>
              {profile.examinationAndReportReferences.length === 0 ? (
                <p className="px-5 py-8 text-sm text-slate-500">No examination or report event references are stored.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {profile.examinationAndReportReferences.map((event) => (
                    <div key={event.eventId} className="px-5 py-4">
                      <p className="text-sm font-semibold text-slate-900">{humanize(event.eventType)}</p>
                      <p className="mt-1 break-all text-xs text-slate-500">{event.eventId} · {formatTimestamp(event.timestamp)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="mt-6 flex flex-wrap gap-3">
            <Link to={`/custody-audit?evidenceId=${encodeURIComponent(profile.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Chain of Custody
            </Link>
            <Link to={`/signatures?evidenceId=${encodeURIComponent(profile.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              Signature Verification
            </Link>
            <Link to={`/blockchain?evidenceId=${encodeURIComponent(profile.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              <Blocks className="h-4 w-4" aria-hidden="true" />
              Blockchain Monitoring
            </Link>
            <Link to={`/transfers?evidenceId=${encodeURIComponent(profile.evidenceId)}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
              Related Transfers
            </Link>
          </section>
        </>
      )}
    </div>
  )
}
