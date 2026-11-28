import { NavLink } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ShieldCheck, X } from 'lucide-react'
import { navigationGroups } from './navigationConfig'
import { useAuth } from '../../app/AuthContext'

interface SidebarProps {
  open: boolean
  collapsed: boolean
  onClose: () => void
  onToggleCollapsed: () => void
  mobile?: boolean
}

export function Sidebar({
  open,
  collapsed,
  onClose,
  onToggleCollapsed,
  mobile = false,
}: SidebarProps) {
  const { user } = useAuth()
  const widthClass = collapsed && !mobile ? 'lg:w-[76px]' : 'lg:w-[260px]'

  return (
    <aside
      className={[
        'fixed inset-y-0 left-0 z-50 flex flex-col bg-[#10213f] text-slate-100 shadow-xl transition-transform duration-200',
        mobile ? 'w-[280px] lg:hidden' : `hidden w-[260px] lg:flex ${widthClass}`,
        mobile && !open ? '-translate-x-full' : '',
        mobile && open ? 'translate-x-0' : '',
      ].join(' ')}
      aria-label="Primary navigation"
    >
      <div className="flex h-20 shrink-0 items-center border-b border-white/10 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-blue-300/30 bg-blue-500/10">
            <ShieldCheck className="h-5 w-5 text-blue-300" aria-hidden="true" />
          </div>
          {(mobile || !collapsed) && (
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold tracking-wide text-white">EviTrace</p>
              <p className="truncate text-xs text-slate-400">Independent Oversight</p>
            </div>
          )}
        </div>
        {mobile ? (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-md p-2 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="ml-auto hidden rounded-md p-2 text-slate-400 hover:bg-white/10 hover:text-white lg:block"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {navigationGroups.map((group) => (
          <div key={group.label} className="mb-5">
            {(mobile || !collapsed) && (
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                {group.label}
              </p>
            )}
            <div className="space-y-1">
              {group.items
                .filter((item) => {
                  if (item.to === '/users') return user?.role === 'ADMIN'
                  if (item.to === '/audit-logs') return user?.role === 'ADMIN' ||
                    user?.role === 'SENIOR_OFFICER' || user?.role === 'AUDITOR'
                  return true
                })
                .map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={mobile ? onClose : undefined}
                    title={collapsed && !mobile ? item.label : undefined}
                    className={({ isActive }) =>
                      [
                        'flex h-10 items-center rounded-md px-3 text-sm transition-colors',
                        collapsed && !mobile ? 'justify-center' : 'gap-3',
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/[0.07] hover:text-white',
                      ].join(' ')
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    {(mobile || !collapsed) && <span className="truncate">{item.label}</span>}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {(mobile || !collapsed) && (
        <div className="border-t border-white/10 p-4">
          <p className="text-xs leading-5 text-slate-400">
            Independent Institutions
            <br />
            Shared Trust. Verifiable Evidence.
          </p>
        </div>
      )}
    </aside>
  )
}
