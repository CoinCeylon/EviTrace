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

    return (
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
                ) : (
                    <>
                        <h2>{labels[user.role]}</h2>
                        <p className="muted">{{
                            officer: 'Evidence receipt, inspection and examiner assignment',
                            examiner: 'Assigned evidence, examination and report preparation',
                            supervisor: 'Assignment and report review; operational approvals',
                            admin: 'Institutional account and Supervisor Registry management',
                            treasurer: 'Treasury funding and final transaction authorization',
                            recipient: 'Authorized report access'
                        }[user.role]}</p>
                        <p className="practice-note">Staging role workspace. Only server-authorized capabilities are available; live submission remains disabled.</p>
                        <p className="mono">{user.user}</p>

                        <p>
                            Account authentication:
                            {' '}Verified
                        </p>

                        <p>
                            Wallet ownership:
                            {' '}
                            {grant
                                ? 'Verified'
                                : 'Not verified'}
                        </p>

                        {grant && (
                            <div className="gad-extra">
                                <p>Last verified payment key</p>

                                <p className="mono gad-hash">
                                    {grant.paymentKeyHash}
                                </p>

                                <p>
                                    Authorization expires:
                                    {' '}
                                    {new Date(
                                        grant.expiresAt
                                    ).toLocaleTimeString()}
                                </p>

                                <p className="muted">
                                    This is the last verified
                                    identity, not a continuous
                                    check of the active wallet.
                                </p>
                            </div>
                        )}

                        <div className="btns">
                            <button
                                className="primary"
                                disabled={busy}
                                onClick={verifyWallet}
                            >
                                {busy
                                    ? 'Request in progress…'
                                    : grant
                                        ? 'Verify wallet again'
                                        : 'Connect and verify 1AM'}
                            </button>

                            <button
                                disabled={busy}
                                onClick={signOut}
                            >
                                Sign out
                            </button>
                        </div>

                        <hr />

                        {grant && (
                            <CardanoRoleWorkspace key={grant.verifiedAt} api={stagingApi} user={user}
                                disabled={busy} registryActions={capabilities.registry}/>
                        )}
                        {grant && (
                            <CardanoOperationReview
                                key={grant.verifiedAt}
                                api={stagingApi}
                                account={user}
                                queueEnabled={capabilities.queue}
                                signingEnabled={capabilities.signing}
                                disabled={busy}
                            />
                        )}

                        <h3>Workspace capabilities</h3>

                        <p>
                            Cardano operations:
                            {' '}{capabilities.signing ? 'Signing available when authorized' : 'Signing disabled'}
                        </p>

                        <p>
                            Midnight integration:
                            {' '}Awaiting shared SDK
                        </p>
                    </>
                )}
            </section>
        </main>
    )
}
