import './gad-staging.css'
import { CardanoRoleWorkspace } from './CardanoRoleWorkspace'
import { CardanoOperationReview } from './CardanoOperationReview'
import {
    useEffect,
    useRef,
    useState,
    type FormEvent
} from 'react'

import type { User } from './gadBackend'

import {
    verifyRegisteredWallet,
    type VerifiedWallet
} from './cardanoWallet'

class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number
    ) {
        super(message)
    }
}

async function stagingApi<T>(
    path: string,
    body?: unknown
): Promise<T> {
    const response = await fetch(
        '/api/v1' + path,
        {
            credentials: 'same-origin',
            cache: 'no-store',

            ...(body === undefined ? {} : {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(body)
            })
        }
    )

    const data = await response.json()

    if (!response.ok) {
        throw new ApiError(
            data.error || 'Request failed',
            response.status
        )
    }

    return data as T
}

const labels: Record<User['role'], string> = {
    officer: 'GAD Officer',
    examiner: 'Examiner',
    supervisor: 'Supervisor',
    admin: 'IT Administrator',
    treasurer: 'Treasurer',
    recipient: 'Report recipient'
}

export function CardanoSession() {
    const [user, setUser] = useState<User | null>(null)

    const [grant, setGrant] =
        useState<VerifiedWallet | null>(null)

    const [page, setPage] = useState<'work' | 'transactions' | 'identity'>('work')
    const [account, setAccount] = useState('')
    const [password, setPassword] = useState('')

    const [ready, setReady] = useState(false)
    const [available, setAvailable] = useState(false)
    const [capabilities, setCapabilities] = useState({ queue: false, signing: false, registry: false })

    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')

    const lock = useRef(false)

    useEffect(() => {
        let active = true

        async function initialize() {
            try {
                const health = await stagingApi<{
                    mode: string
                    simulation: boolean
                }>('/health')

                if (
                    health.mode !== 'cardano-staging' ||
                    health.simulation !== false
                ) {
                    throw new Error(
                        'Cardano staging backend required'
                    )
                }

                try {
                    const session =
                        await stagingApi<User>('/auth/me')

                    await stagingApi('/cardano/wallet/revoke', {})
                    if (active) setUser(session)

                } catch (e) {
                    if (
                        !(e instanceof ApiError) ||
                        e.status !== 401
                    ) {
                        throw e
                    }
                }

                if (active) setAvailable(true)

            } catch (e) {
                if (active) setError(String(e))
            } finally {
                if (active) setReady(true)
            }
        }

        void initialize()

        return () => { active = false }
    }, [])

    useEffect(() => {
        setCapabilities({ queue: false, signing: false, registry: false })
        if (!user) return
        let active = true
        void stagingApi<{ operationQueue: boolean; frontendSigning: boolean; registryActions: boolean }>('/cardano/capabilities')
            .then(result => {
                if (active) setCapabilities({ queue: result.operationQueue === true, signing: result.frontendSigning === true, registry: result.registryActions === true })
            }).catch(() => { /* Fail closed if the server cannot advertise capabilities. */ })
        return () => { active = false }
    }, [user])

    useEffect(() => {
        if (!user) return

        const timer = window.setTimeout(() => {
            setGrant(null)
            setUser(null)
            setMessage('Session expired. Sign in again.')
        }, Math.max(0, user.exp - Date.now()))

        return () => window.clearTimeout(timer)
    }, [user])

    useEffect(() => {
        if (!grant) return

        const timer = window.setTimeout(() => {
            setGrant(null)
            setMessage('Wallet authorization expired.')
        }, Math.max(0, grant.expiresAt - Date.now()))

        return () => window.clearTimeout(timer)
    }, [grant])

    async function run(action: () => Promise<void>) {
        if (lock.current) return

        lock.current = true
        setBusy(true)
        setError('')
        setMessage('')

        try {
            await action()
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : 'Wallet or backend request failed'
            )
        } finally {
            lock.current = false
            setBusy(false)
        }
    }

    function signIn(e: FormEvent) {
        e.preventDefault()

        void run(async () => {
            try {
                const session = await stagingApi<User>(
                    '/auth/login',
                    {
                        user: account.trim(),
                        password
                    }
                )

                setGrant(null)
                setUser(session)
                setPage('work')

            } finally {
                setPassword('')
            }
        })
    }

    function verifyWallet() {
        if (!user) return

        const expected = user

        void run(async () => {
            setGrant(null)
            await stagingApi('/cardano/wallet/revoke', {})

            const result =
                await verifyRegisteredWallet(stagingApi)

            if (
                result.userId !== expected.user ||
                result.role !== expected.role ||
                expected.exp <= Date.now()
            ) {
                throw new Error(
                    'Authenticated session identity mismatch'
                )
            }

            setGrant(result)
            setMessage('Registered wallet ownership verified.')
        })
    }

    function signOut() {
        void run(async () => {
            try {
                await stagingApi('/auth/logout', {})
            } catch (e) {
                if (
                    !(e instanceof ApiError) ||
                    e.status !== 401
                ) {
                    throw e
                }
            }

            setGrant(null)
            setUser(null)
            setPassword('')
            setMessage('Signed out.')
        })
    }

    if (!user || !ready || !available) return (
        <main className="gad-login">
            <section className="card">
                <h1>EviTrace · GAD</h1>
                <h2>Cardano staging workspace</h2>

                <p className="practice-note">
                    Development environment.
                    Real wallet ownership verification.
                    Live operational transactions are not enabled.
                </p>

                {error &&
                    <p className="err" role="alert">
                        {error}
                    </p>
                }

                {message &&
                    <p role="status">{message}</p>
                }

                {!ready ? (
                    <p>Connecting to staging backend…</p>
                ) : !available ? (
                    <button
                        onClick={() => location.reload()}
                    >
                        Retry connection
                    </button>
                ) : !user ? (
                    <form onSubmit={signIn}>
                        <label>
                            User ID
                            <input
                                required
                                autoComplete="username"
                                value={account}
                                disabled={busy}
                                onChange={e =>
                                    setAccount(e.target.value)
                                }
                            />
                        </label>

                        <label>
                            Password
                            <input
                                required
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                disabled={busy}
                                onChange={e =>
                                    setPassword(e.target.value)
                                }
                            />
                        </label>

                        <button
                            className="primary"
                            disabled={busy}
                        >
                            {busy ? 'Signing in…' : 'Sign in'}
                        </button>
                    </form>
                ) : null}
            </section>
        </main>
    )

    const roleTitle = {officer:'Evidence inbox', examiner:'My examinations', supervisor:'Review and approvals', admin:'Institutional administration', treasurer:'Treasury authorization', recipient:'Report access'}[user.role]
    const roleDescription = {officer:'Inspect received evidence and prepare custody or assignment requests.', examiner:'Manage assigned examinations and confidential report versions.', supervisor:'Review authorized examinations and report versions.', admin:'Inspect institutional accounts and the Supervisor Registry.', treasurer:'Review authorized transaction requests and their signing status.', recipient:'Access authorized reports when release is enabled.'}[user.role]
    return <div className="staging-shell">
        <header className="staging-top">
            <div className="staging-brand"><span className="staging-mark" aria-hidden="true">E</span><div><strong>EviTrace</strong><span>Government Analyst Department</span></div></div>
            <div className="staging-top-right"><span className="staging-env">Local staging · no live transactions</span><span className="staging-user">{labels[user.role]}<small>{user.user}</small></span><button disabled={busy} onClick={signOut}>Sign out</button></div>
        </header>
        <aside className="staging-sidebar">
            <p className="staging-nav-label">WORKSPACE</p>
            <nav aria-label="Institutional workspace">
                <button aria-current={page==='work'?'page':undefined} onClick={()=>setPage('work')}>{roleTitle}</button>
                <button aria-current={page==='transactions'?'page':undefined} onClick={()=>setPage('transactions')}>Transaction review</button>
                <button aria-current={page==='identity'?'page':undefined} onClick={()=>setPage('identity')}>Identity &amp; system status</button>
            </nav>
            <div className="staging-side-note"><strong>Development environment</strong><p>Real account and wallet verification. Cardano submission and Midnight verification are not activated.</p></div>
        </aside>
        <main className="staging-main">
            <div className="staging-heading"><div><p className="staging-eyebrow">GAD / {labels[user.role]}</p><h1>{page==='work'?roleTitle:page==='transactions'?'Cardano transaction review':'Identity & system status'}</h1><p className="muted">{page==='work'?roleDescription:page==='transactions'?'Review only the operations your authenticated role is permitted to access.':'Account, wallet authorization and integration capabilities.'}</p></div></div>
            <div className="staging-status-grid">
                <div className="staging-stat"><span>Institutional account</span><strong className="staging-ok">Verified</strong><small>{user.user}</small></div>
                <div className="staging-stat"><span>Wallet ownership</span><strong className={grant?'staging-ok':'staging-warn'}>{grant?'Verified':'Verification required'}</strong><small>{grant?'Expires '+new Date(grant.expiresAt).toLocaleTimeString():'Connect registered 1AM wallet'}</small></div>
                <div className="staging-stat"><span>Cardano operations</span><strong>{capabilities.signing?'Authorized signing':'Signing disabled'}</strong><small>No live submission</small></div>
                <div className="staging-stat"><span>Midnight</span><strong className="staging-warn">Awaiting SDK</strong><small>Confidential proof integration pending</small></div>
            </div>
            <div className="staging-actions"><button className="primary" disabled={busy} onClick={verifyWallet}>{busy?'Request in progress…':grant?'Verify wallet again':'Connect and verify 1AM'}</button>{grant&&<span className="muted">Last verified identity, not a continuous wallet check.</span>}</div>
            {error&&<p className="err staging-alert" role="alert">{error}</p>}{message&&<p className="staging-alert" role="status">{message}</p>}
            {!grant&&<section className="staging-panel"><h2>Verify your registered wallet</h2><p>Use the correct 1AM testnet wallet. Institutional data and transaction queues remain unavailable until ownership is verified.</p></section>}
            {grant&&<div hidden={page!=='work'} className="staging-panel"><CardanoRoleWorkspace key={grant.verifiedAt} api={stagingApi} user={user} disabled={busy} registryActions={capabilities.registry}/></div>}
            {grant&&<div hidden={page!=='transactions'} className="staging-panel"><CardanoOperationReview key={grant.verifiedAt} api={stagingApi} account={user} queueEnabled={capabilities.queue} signingEnabled={capabilities.signing} disabled={busy}/></div>}
            {page==='identity'&&<section className="staging-panel"><h2>Registered identity</h2><dl className="staging-details"><dt>Account</dt><dd>{user.user}</dd><dt>Role</dt><dd>{labels[user.role]}</dd><dt>Payment key (last verified)</dt><dd className="mono gad-hash">{grant?.paymentKeyHash||'Not verified'}</dd><dt>Authorization expiry</dt><dd>{grant?new Date(grant.expiresAt).toLocaleString():'Not verified'}</dd><dt>Operation queue</dt><dd>{capabilities.queue?'Available':'Unavailable'}</dd><dt>Registry actions</dt><dd>{capabilities.registry?'Available when authorized':'Disabled'}</dd></dl><p className="practice-note">No simulated confirmations are used by this workspace. A confirmed institutional Registry and trusted ledger provider are required for live operations.</p></section>}
        </main>
    </div>
}
