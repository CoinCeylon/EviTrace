import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar } from '../navigation/Sidebar'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthContext'

const pageNames: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/institutions': 'Institutions',
  '/evidence': 'Evidence Tracking',
  '/custody-audit': 'Chain of Custody Audit',
  '/transfers': 'Transfers',
  '/blockchain': 'Blockchain Monitoring',
  '/signatures': 'Digital Signatures',
  '/alerts': 'Alerts',
  '/reports': 'Reports',
  '/users': 'User Management',
  '/audit-logs': 'Audit Logs',
}

export function AppLayout() {
  const { user, loading } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()
  const pageTitle = pageNames[location.pathname] ?? 'EviTrace Oversight'

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Restoring secure session...
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-[#f4f7fb]">
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-slate-950/45 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation overlay"
        />
      )}
      <Sidebar
        open={mobileOpen}
        collapsed={collapsed}
        onClose={() => setMobileOpen(false)}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        mobile
      />
      <Sidebar
        open={false}
        collapsed={collapsed}
        onClose={() => setMobileOpen(false)}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
      />

      <div className={collapsed ? 'lg:pl-[76px]' : 'lg:pl-[260px]'}>
        <Header pageTitle={pageTitle} onMenuClick={() => setMobileOpen(true)} />
        <main className="min-h-[calc(100vh-5rem)]">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
