import {
  Blocks,
  ClipboardCheck,
  FileCheck2,
  FolderSearch,
  GitBranch,
  PackageCheck,
  PackageOpen,
  Signature,
} from 'lucide-react'
import type { EvidenceTimelineItem } from '../../types/evidence'

function humanize(value: string) {
  return value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')
}

function iconForEvent(eventType: string) {
  if (eventType === 'EVIDENCE_REGISTRATION') return FolderSearch
  if (eventType === 'TRANSFER_INITIATION') return PackageOpen
  if (eventType === 'RECEIPT_ACKNOWLEDGEMENT') return PackageCheck
  if (eventType === 'TRANSFER_REJECTION') return ClipboardCheck
  if (eventType === 'EXAMINATION_START' || eventType === 'EXAMINATION_COMPLETION') return GitBranch
  if (eventType === 'REPORT_ISSUANCE') return FileCheck2
  return Signature
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value)
}

export function EvidenceTimeline({ items }: { items: EvidenceTimelineItem[] }) {
  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value))

  if (items.length === 0) {
    return (
      <div className="px-5 py-10 text-center text-sm text-slate-500">
        No recorded lifecycle events are available.
      </div>
    )
  }

  return (
    <div className="px-5 py-5">
      <ol className="relative border-l border-slate-200">
        {items.map((item) => {
          const Icon = iconForEvent(item.eventType)
          return (
            <li key={item.eventId} className="relative ml-5 pb-7 last:pb-0">
              <div className="absolute -left-[29px] flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <article>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">{humanize(item.eventType)}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      {item.institutionName} · {item.sourceInstitutionName}
                    </p>
                    {item.relatedTransferReference && (
                      <p className="mt-1 text-xs text-slate-500">
                        Transfer reference: {item.relatedTransferReference}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <p className="text-xs text-slate-600">{formatTimestamp(item.timestamp)}</p>
                    <p className="mt-1 text-[11px] text-slate-500">Recorded sequence {item.sequenceNumber}</p>
                    {item.isDemo && <p className="mt-1 text-[11px] font-medium text-blue-700">Demo event</p>}
                  </div>
                </div>

                <details className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                    Technical recorded details
                  </summary>
                  <dl className="mt-3 space-y-3">
                    <div>
                      <dt className="text-[11px] text-slate-500">Event ID</dt>
                      <dd className="mt-1 break-all text-xs text-slate-800">{item.eventId}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Previous event hash</dt>
                      <dd className="mt-1 break-all font-mono text-[11px] text-slate-800">
                        {item.previousEventHash ?? 'Not recorded'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Current event hash</dt>
                      <dd className="mt-1 flex items-start gap-2 break-all font-mono text-[11px] text-slate-800">
                        <span className="min-w-0">{item.currentEventHash}</span>
                        <button
                          type="button"
                          onClick={() => void copyText(item.currentEventHash)}
                          className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold"
                          aria-label={`Copy current event hash for ${item.eventId}`}
                        >
                          Copy
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Signature presence</dt>
                      <dd className="mt-1 text-xs text-slate-800">
                        {item.signatureReferencePresent
                          ? `Signature record present${item.signatureKeyId ? ` · Key ${item.signatureKeyId}` : ''}`
                          : 'No signature record present'}
                        {' · Not independently verified'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Cardano transaction</dt>
                      <dd className="mt-1 break-all font-mono text-[11px] text-slate-800">
                        {item.cardanoTransactionReference ? (
                          <span className="flex items-start gap-2">
                            <Blocks className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="min-w-0">{item.cardanoTransactionReference}</span>
                          </span>
                        ) : 'No Cardano transaction reference recorded'}
                      </dd>
                    </div>
                  </dl>
                </details>
              </article>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
