import {navigation,describe,Overview,type Page} from './Workflow'
import {Icon} from './RoleUi'
import { Brand, PasswordField } from './Desk'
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
    const [compact, setCompact] = useState(false)
    const [user, setUser] = useState<User | null>(null)

    const [grant, setGrant] =
        useState<VerifiedWallet | null>(null)

    const [page, setPage] = useState<Page>('home')
    const [account, setAccount] = useState('')
    const [password, setPassword] = useState('')

    const [ready, setReady] = useState(false)
    const [available, setAvailable] = useState(false)
    const [capabilities, setCapabilities] = useState({ live:false,delivery:false,queue: false, signing: false, registry: false })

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
        setCapabilities({ live:false,delivery:false,queue: false, signing: false, registry: false })
        if (!user) return
        let active = true
        void stagingApi<{ livePreprod?:boolean;delivery?:boolean;operationQueue: boolean; frontendSigning: boolean; registryActions: boolean }>('/cardano/capabilities')
            .then(result => {
                if (active) setCapabilities({ live:result.livePreprod===true,delivery:result.delivery===true,queue: result.operationQueue === true, signing: result.frontendSigning === true, registry: result.registryActions === true })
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
                setPage('home')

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
                <Brand/><h1>Sign in</h1>
                <h2>Cardano staging workspace</h2>

                <p className="practice-note">
                    Staging environment.
                    Real wallet ownership verification.
                    Check transaction permissions after sign-in.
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

                        <PasswordField required
                                autoComplete="current-password"
                                value={password}
                                disabled={busy}
                                onChange={e =>
                                    setPassword(e.target.value)
                                } />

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

    const links=navigation(user.role)
    const current=links.includes(page)?page:'home'
    const [title,,description]=describe(current)
    const transactionPage=['transactions','pending','history'].includes(current)
    const identityPage=current==='identity'||current==='treasury'
    const workspace=!transactionPage&&!identityPage&&!['home','issued','reports'].includes(current)
    function open(next:Page){
        if(next===current)return
        const dirty=document.querySelector('.staging-panel textarea, .staging-panel input[type=file]')
        if(dirty && Array.from(document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('.staging-panel textarea,.staging-panel input[type=file]')).some(e=>e.value) && !window.confirm('Leave this page? Unsaved text or selected files will be cleared.'))return
        setPage(next)
        window.scrollTo(0,0)
    }
    return <div className={'staging-shell'+(compact?' desk-mini':'')}>
        <header className="staging-top">
            <Brand/>
            <div className="staging-top-right">
                <span className="staging-env">{capabilities.live?'Cardano Preprod · Network enabled':'Cardano staging · No live submission'}</span>
                <span className="desk-avatar" aria-hidden="true">{labels[user.role].split(' ').map(x=>x[0]).slice(0,2).join('')}</span>
                <span className="staging-user">{labels[user.role]}<small>{user.user}</small></span>
                <button disabled={busy} onClick={signOut}>Sign out</button>
            </div>
        </header>
        <aside className="staging-sidebar">
            <div className="desk-nav-head"><p className="staging-nav-label">WORKSPACE</p>
                <button className="desk-collapse" aria-expanded={!compact} aria-label={compact?'Expand navigation':'Collapse navigation'} onClick={()=>setCompact(!compact)}><Icon name="arrow"/></button>
            </div>
            <nav aria-label="Institutional workspace">
                {links.map(id=>{
                    const [label,icon]=describe(id)
                    return <button key={id} aria-current={current===id?'page':undefined} title={label} aria-label={label} onClick={()=>open(id)}><Icon name={icon}/><span>{label}</span></button>
                })}
            </nav>
            <div className="staging-side-note"><strong>Staging environment</strong><p>Use testnet wallets only. {capabilities.live?'Treasurer submission enabled on Preprod.':'Live transaction submission is disabled.'}</p></div>
        </aside>
        <main className="staging-main">
            <div className="staging-heading"><div><p className="staging-eyebrow">GAD / {labels[user.role]}</p><h1>{title}</h1><p className="muted">{description}</p></div></div>
            <div className="staging-status-grid">
                <div className="staging-stat"><span><Icon name="users"/>Institutional account</span><strong className="staging-ok">Verified</strong><small>{user.user}</small></div>
                <div className="staging-stat"><span><Icon name="wallet"/>Wallet ownership</span><strong className={grant?'staging-ok':'staging-warn'}>{grant?'Verified':'Verification required'}</strong><small>{grant?'Expires '+new Date(grant.expiresAt).toLocaleTimeString():'Registered 1AM wallet'}</small></div>
                <div className="staging-stat"><span><Icon name="lock"/>Cardano operations</span><strong>{capabilities.signing?'Authorized signing':'Signing disabled'}</strong><small>{capabilities.live?'Preprod only':'No live submission'}</small></div>
                <div className="staging-stat"><span><Icon name="check"/>Verification scope</span><strong>Cardano only</strong><small>No zero-knowledge proofs</small></div>
            </div>
            <section className={'desk-access'+(grant?' granted':'')}>
                <Icon name={grant?'check':'wallet'}/>
                <div aria-live="polite"><h2>{grant?'Wallet verified':message==='Wallet authorization expired.'?'Wallet authorization expired':'Verify your registered wallet'}</h2>
                <p>{grant?'Ownership was checked at verification. Switching wallets requires a new check.':'Connect your registered 1AM testnet wallet to view records and transaction requests.'}</p></div>
                <button className={grant?'':'primary'} disabled={busy} onClick={verifyWallet}>{busy?'Request in progress…':grant?'Verify wallet again':'Connect and verify 1AM'}</button>
            </section>
            {error&&<p className="err staging-alert" role="alert">{error}</p>}
            {current==='home'&&<Overview role={user.role} open={open}/>}
            {current==='issuance'&&<section className="flow-steps"><strong>1 · Supervisor approval</strong><strong>2 · Examiner recording draft</strong><strong>3 · Cardano confirmation</strong><strong>4 · {capabilities.delivery?'Scoped Police B delivery':'Delivery not configured'}</strong></section>}
            {['issued','reports'].includes(current)&&<section className="staging-panel desk-empty"><Icon name="lock"/><strong>Release list unavailable</strong><p>Check recorded report delivery with Police B. This page has no release history feed. Review copies are confidential and unissued.</p></section>}
            {grant&&workspace&&<div className="staging-panel"><CardanoRoleWorkspace page={current} key={current+grant.verifiedAt} api={stagingApi} user={user} disabled={busy} registryActions={capabilities.registry}/></div>}
            {grant&&transactionPage&&<div className="staging-panel"><CardanoOperationReview live={capabilities.live} delivery={capabilities.delivery} view={current} key={current+grant.verifiedAt} api={stagingApi} account={user} queueEnabled={capabilities.queue} signingEnabled={capabilities.signing} disabled={busy}/></div>}
            {identityPage&&<section className="staging-panel"><h2>Registered identity</h2><dl className="staging-details"><dt>Account</dt><dd>{user.user}</dd><dt>Role</dt><dd>{labels[user.role]}</dd><dt>Payment key (last verified)</dt><dd className="mono gad-hash">{grant?.paymentKeyHash||'Not verified'}</dd><dt>Authorization expiry</dt><dd>{grant?new Date(grant.expiresAt).toLocaleString():'Not verified'}</dd><dt>Operation queue</dt><dd>{capabilities.queue?'Available':'Unavailable'}</dd><dt>Registry actions</dt><dd>{capabilities.registry?'Available when authorized':'Disabled'}</dd></dl><p className="practice-note">No simulated confirmations are used by this workspace. A confirmed institutional Registry and trusted ledger provider are required for live operations.</p></section>}
        </main>
    </div>
}
