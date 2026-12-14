import type { ReactNode } from 'react'

interface PrintableReportProps {
  title: string
  metadata: Record<string, unknown>
  children: ReactNode
}

export function PrintableReport({ title, metadata, children }: PrintableReportProps) {
  const meta = metadata as {
    reportReference?: string
    generatedAtUtc?: string
    syntheticDataIndicator?: boolean
    generatedBy?: { fullName?: string; role?: string }
    limitations?: string[]
    dataDigestSha256?: string
    subjectIdentifier?: string
    applicableDateRange?: { dateFrom?: string | null; dateTo?: string | null }
  }

  return (
    <div className="print-report mx-auto max-w-[210mm] bg-white text-slate-950">
      <header className="border-b-2 border-slate-900 pb-4 report-header">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">EviTrace · Independent Oversight</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-xs text-slate-600">
          Report reference: {meta.reportReference ?? 'Transient'} · Generated: {meta.generatedAtUtc ?? 'Unknown'} UTC
        </p>
        {meta.generatedBy && (
          <p className="mt-1 text-xs text-slate-600">
            Prepared by: {meta.generatedBy.fullName ?? 'Unknown'} · {meta.generatedBy.role ?? 'Unknown role'}
          </p>
        )}
      </header>
      {meta.syntheticDataIndicator && (
        <div className="mt-4 border-l-4 border-slate-700 bg-slate-50 px-4 py-3 text-xs font-bold">
          SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.
        </div>
      )}
      <main className="mt-5">{children}</main>
      {meta.limitations && meta.limitations.length > 0 && (
        <section className="mt-8 border-t border-slate-300 pt-4 break-inside-avoid">
          <h2 className="text-sm font-bold">Limitations</h2>
          <ul className="mt-2 list-disc pl-5 text-xs leading-5">
            {meta.limitations.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      )}
      {meta.dataDigestSha256 && (
        <section className="mt-5 border-t border-slate-300 pt-4 break-inside-avoid">
          <h2 className="text-sm font-bold">Report Integrity Details</h2>
          <p className="mt-2 break-all font-mono text-[10px] leading-5 text-slate-700">
            SHA-256 report-data snapshot: {meta.dataDigestSha256}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-slate-600">
            This digest covers the canonical report-data snapshot. It is not a digital signature and does not hash or protect the exact exported PDF bytes.
          </p>
        </section>
      )}
      <footer className="mt-8 border-t-2 border-slate-900 pt-3 text-[10px] text-slate-600">
        EviTrace · Digital Evidence Oversight System · {meta.reportReference ?? 'Transient report reference'}
      </footer>
    </div>
  )
}
