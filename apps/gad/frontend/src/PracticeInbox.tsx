import { useEffect, useState, type ReactNode } from 'react'

type InboxState = 'loading' | 'ready' | 'empty' | 'error'

export function PracticeInbox({ children }: { children: ReactNode }) {
  const [state, setState] = useState<InboxState>('loading')

  useEffect(() => {
    const scenario = new URLSearchParams(window.location.search).get('demo')
    const timer = window.setTimeout(() => {
      if (scenario === 'empty') setState('empty')
      else if (scenario === 'error') setState('error')
      else setState('ready')
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [])

  if (state === 'ready') return <>{children}</>

  return (
    <div className="empty">
      {state === 'loading' && (
        <div className="skeleton" role="status">
          <p>Loading incoming transfers…</p>
          <i />
          <i />
          <i />
        </div>
      )}
      {state === 'empty' && (
        <>
          <p>No incoming transfers are waiting for GAD.</p>
          <p className="muted">
            Practice mode: no live Police B delivery is connected.
          </p>
        </>
      )}
      {state === 'error' && (
        <>
          <p role="alert">
            The inbox could not be loaded. Refresh the page to try again.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </>
      )}
    </div>
  )
}
