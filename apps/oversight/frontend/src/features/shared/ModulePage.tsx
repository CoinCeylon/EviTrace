import type { LucideIcon } from 'lucide-react'
import { PageHeader } from '../../components/layout/PageHeader'
import { EmptyState } from '../../components/ui/EmptyState'

interface ModulePageProps {
  title: string
  description: string
  purpose: string
  icon: LucideIcon
}

export function ModulePage({ title, description, purpose, icon: Icon }: ModulePageProps) {
  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title={title}
        description={description}
        icon={<Icon className="h-5 w-5" aria-hidden="true" />}
      />
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <EmptyState
          icon={<Icon className="h-5 w-5" aria-hidden="true" />}
          title="Module pending development"
          description={`${purpose} Live data and controls will be available in a later task.`}
        />
      </section>
    </div>
  )
}
