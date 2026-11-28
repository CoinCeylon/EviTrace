import { useEffect, useState } from 'react'
import axios from 'axios'
import { PageHeader } from '../../components/layout/PageHeader'
import { getUsers } from '../../services/userService'

export function UsersPage() {
  const [data, setData] = useState<{ data: Array<Record<string, unknown>> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    getUsers(controller.signal)
      .then(setData)
      .catch((requestError: unknown) => {
        if (!axios.isCancel(requestError)) setError('Unable to retrieve users.')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [])

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader title="User Management" description="Administrator-controlled Oversight user directory." />
      {loading && <p className="text-sm text-slate-500">Loading users...</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {data && (
        <section className="rounded-lg border border-slate-200 bg-white">
          {data.data.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No users are recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.data.map((user) => (
                <div key={String(user.id)} className="grid gap-3 px-5 py-4 sm:grid-cols-4">
                  <p className="text-sm font-semibold text-slate-900">{String(user.fullName)}</p>
                  <p className="text-xs text-slate-600">{String(user.email)}</p>
                  <p className="text-xs text-slate-600">{String(user.role).replace('_', ' ')}</p>
                  <p className="text-xs text-slate-600">{user.isActive ? 'Active' : 'Inactive'}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
