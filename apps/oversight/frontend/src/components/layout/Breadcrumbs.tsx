import { ChevronRight } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

const pageNames: Record<string, string> = {
  dashboard: 'Dashboard',
  institutions: 'Institutions',
  evidence: 'Evidence Tracking',
  'custody-audit': 'Chain of Custody Audit',
  transfers: 'Transfers',
  blockchain: 'Blockchain Monitoring',
  signatures: 'Digital Signatures',
  alerts: 'Alerts',
  reports: 'Reports',
  users: 'User Management',
  'audit-logs': 'Audit Logs',
  login: 'Login',
}

export function Breadcrumbs() {
  const location = useLocation()
  const segments = location.pathname.split('/').filter(Boolean)
  const current = pageNames[segments[0]] ?? 'Page not found'

  return (
    <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-sm sm:flex">
      <Link
        to="/dashboard"
        className="text-slate-500 transition-colors hover:text-slate-800"
      >
        Oversight
      </Link>
      <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
      <span className="font-medium text-slate-800" aria-current="page">
        {current}
      </span>
    </nav>
  )
}
