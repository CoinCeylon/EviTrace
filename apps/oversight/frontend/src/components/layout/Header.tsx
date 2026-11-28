import { Bell, CircleUserRound, Menu } from 'lucide-react'
import { Breadcrumbs } from './Breadcrumbs'
import { useAuth } from '../../app/AuthContext'

interface HeaderProps {
  onMenuClick: () => void
  pageTitle: string
}

export function Header({ onMenuClick, pageTitle }: HeaderProps) {
  const { user, logout } = useAuth()
  return (
    <header className="sticky top-0 z-30 flex h-20 items-center border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onMenuClick}
        className="mr-3 rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="min-w-0">
        <div className="mb-1 lg:hidden">
          <p className="truncate text-sm font-semibold text-slate-900">{pageTitle}</p>
        </div>
        <Breadcrumbs />
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 md:inline-flex">
          Development / Demo
        </span>
        <button
          type="button"
          className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          aria-label="Open notifications"
          title="Notifications"
          onClick={() => window.location.assign('/alerts')}
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3">
          <CircleUserRound className="h-8 w-8 text-slate-400" aria-hidden="true" />
          <div className="hidden leading-tight sm:block">
            <p className="text-xs font-semibold text-slate-800">{user?.fullName ?? 'Session unavailable'}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{user?.role.replace('_', ' ') ?? 'Unknown role'}</p>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void logout()}
              className="hidden rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 md:inline"
            >
              Sign out
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
