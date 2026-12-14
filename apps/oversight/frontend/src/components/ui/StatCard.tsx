import type { LucideIcon } from 'lucide-react'

interface StatCardProps {
  label: string
  value: string
  description: string
  icon: LucideIcon
}

export function StatCard({ label, value, description, icon: Icon }: StatCardProps) {
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-50 text-blue-700">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{description}</p>
    </article>
  )
}
