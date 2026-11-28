import type { ReactNode } from 'react'

export function ReportMetadata({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-y border-slate-300 py-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="break-inside-avoid">
          <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
          <dd className="mt-1 break-words text-xs leading-5 text-slate-900">{value ?? 'Not recorded'}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ReportSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 break-inside-avoid">
      <h2 className="border-b border-slate-300 pb-2 text-sm font-bold text-slate-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function ReportMetric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="border-l-2 border-slate-300 pl-3 break-inside-avoid">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-slate-950">{value}</p>
    </div>
  )
}

export function ReportTable({
  headers,
  rows,
}: {
  headers: string[]
  rows: Array<Array<ReactNode>>
}) {
  if (rows.length === 0) {
    return <p className="text-xs leading-5 text-slate-500">No records are available.</p>
  }
  return (
    <div className="overflow-hidden">
      <table className="w-full table-fixed border-collapse text-xs">
        <thead className="table-header-group">
          <tr className="border-y border-slate-300 bg-slate-50">
            {headers.map((header) => (
              <th key={header} className="px-2 py-2 text-left align-top font-bold text-slate-700">{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-slate-200 break-inside-avoid">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="break-words px-2 py-2 align-top leading-5 text-slate-800">{cell ?? 'Not recorded'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function StatusBadge({ label, tone = 'neutral' }: {
  label: ReactNode
  tone?: 'neutral' | 'success' | 'warning' | 'danger'
}) {
  const classes = {
    neutral: 'border-slate-300 bg-slate-100 text-slate-700',
    success: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-300 bg-amber-50 text-amber-800',
    danger: 'border-rose-300 bg-rose-50 text-rose-800',
  }
  return (
    <span className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-bold ${classes[tone]}`}>
      {label}
    </span>
  )
}

export function HumanTimestamp({ value }: { value: unknown }) {
  if (typeof value !== 'string') return <>Not recorded</>
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return <>{value}</>
  return (
    <>
      {new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZoneName: 'short',
      }).format(date)}
    </>
  )
}

export function humanize(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Not recorded'
  if (typeof value !== 'string') return String(value)
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ')
}
