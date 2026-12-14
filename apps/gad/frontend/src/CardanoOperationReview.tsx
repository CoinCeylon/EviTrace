import { useRef, useState } from 'react'

import {
    readCardanoOperation,
    signReviewedOperation,
    type SigningAccount,
    type CardanoOperation
} from './cardanoWallet'

type Api = <T>(
    path: string,
    body?: unknown
) => Promise<T>

const operationLabels: Record<string, string> = {
    ACCEPT_EVIDENCE: 'Evidence custody acceptance',
    ASSIGN_EXAMINER: 'Examiner assignment',
    RECORD_REPORT: 'Forensic report recording',
    INITIALIZE_REGISTRY: 'Initialize Supervisor Registry',
    REPLACE_SUPERVISOR: 'Replace Supervisor'
}

const roleLabels: Record<string, string> = {
    officer: 'GAD Officer',
    examiner: 'Examiner',
    supervisor: 'Supervisor',
    admin: 'IT Administrator',
    treasurer: 'Treasurer'
}

function formatAda(lovelace: string): string {
    if (!/^[0-9]+$/.test(lovelace)) {
        throw new Error('Invalid fee amount')
    }

    const amount = BigInt(lovelace)

    return (
        (amount / 1000000n).toString() +
        '.' +
        (amount % 1000000n)
            .toString()
            .padStart(6, '0') +
        ' tADA'
    )
}

export function CardanoOperationReview({
    api,
    disabled = false,
    account,
    live=false, delivery=false,
    view='transactions',
    queueEnabled = false,
    signingEnabled = false
}: {
    api: Api
    disabled?: boolean
    account: SigningAccount
    live?:boolean
    delivery?:boolean
    view?: string
    queueEnabled?: boolean
    signingEnabled?: boolean
}) {
    const [operationId, setOperationId] = useState('')

    const [operation, setOperation] =
        useState<CardanoOperation | null>(null)

    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [queue, setQueue] = useState<CardanoOperation[] | null>(null)
    const [confirmedReview, setConfirmedReview] = useState(false)
    const [message, setMessage] = useState('')

    const lock = useRef(false)

    async function loadOperation(id = operationId.trim()) {
        if (lock.current || disabled) return

        lock.current = true
        setBusy(true)
        setError('')
        setOperation(null)
        setConfirmedReview(false)
        setMessage('')

        try {
            const result = await readCardanoOperation(
                api,
                id
            )

            if (result.canSign) {
                const review = result.review

                if (
                    !review ||
                    review.transactionId !==
                        result.transactionId ||
                    !/^[0-9]+$/.test(
                        review.feeLovelace
                    ) ||
                    !review.transactionBody
                ) {
                    throw new Error(
                        'Valid transaction review unavailable'
                    )
                }
            }

            setOperation(result)

        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : 'Unable to retrieve operation'
            )
        } finally {
            lock.current = false
            setBusy(false)
        }
    }

    async function loadQueue() {
        if (lock.current || disabled || !queueEnabled) return
        lock.current = true
        setBusy(true)
        setQueue(null)
        setError('')
        try {
            const result = await api<{ operations: CardanoOperation[] }>('/cardano/operations')
            if (!Array.isArray(result.operations) || result.operations.length > 100) {
                throw new Error('Invalid operation queue')
            }
            setQueue(result.operations.filter(item=>{
                const pending=item.status==='AWAITING_SIGNATURES'&&item.nextSigner===account.role
                return view==='pending'?pending:view==='history'?!['DRAFT','AWAITING_SIGNATURES','READY_FOR_SUBMISSION'].includes(item.status):true
            }))
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Queue unavailable')
        } finally {
            lock.current = false
            setBusy(false)
        }
    }

    async function perform(action:'prepare'|'submit'|'reconcile'|'deliver'){
        if(!live||disabled||lock.current)return
        const id=action==='prepare'?operationId.trim():operation?.operationId
        if(!id||!(/^[A-Za-z0-9_-]{1,128}$/).test(id))return
        const tx=operation?.transactionId
        const prompt=action==='prepare'?'Reserve testnet inputs and prepare this draft?':
            action==='submit'?'Broadcast this signed transaction ONCE on Cardano Preprod?':
            'Send the confirmed receipt or approved report metadata to Police B?'
        if(action!=='reconcile'&&!window.confirm(prompt+'\n'+id+(action==='prepare'?'':'\n'+tx)))return
        lock.current=true
        setError('');setMessage('');setBusy(true);setQueue(null);setConfirmedReview(false);setOperation(null)
        try{
            const result=await api<{status:string}>('/cardano/live/'+id+'/'+action,action==='prepare'?{}:{transactionId:tx})
            setOperationId(id)
            setMessage(result.status+' · '+id+(action==='deliver'?' · Verify receipt with Police B.':' · Review the operation again for the next step.'))
        }catch{
            setError('Action incomplete or result unknown. Reload the operation. Check confirmation before any resend.')
        }finally{lock.current=false;setBusy(false)}
    }

    async function approve() {
        if (lock.current || disabled || !signingEnabled || !confirmedReview || !operation?.canSign) return
        lock.current = true
        setBusy(true)
        setError('')
        setMessage('')
        setConfirmedReview(false)
        const reviewed = operation
        setOperation(null)
        setQueue(null)
        try {
            const result = await signReviewedOperation(api, reviewed, account)
            setMessage('Witness recorded. ' + result.signatureCount + ' signature(s). ' +
                (result.status === 'READY_FOR_SUBMISSION' ? 'Ready for submission, not confirmed.' : 'Awaiting remaining signatures.'))
        } catch (e) {
            setError((e instanceof Error ? e.message : 'Signing request failed') + '. Reload the operation before retrying.')
        } finally {
            lock.current = false
            setBusy(false)
        }
    }

    return (
        <section className="gad-extra">
            <h3>Cardano transaction review</h3>

            <p className="muted">
                Retrieve a prepared operation that
                your authenticated account is
                authorized to access.
            </p>

            {queueEnabled ? (
                <>
                    <button disabled={busy || disabled} onClick={() => void loadQueue()}>
                        Load authorized operations
                    </button>
                    {queue && (queue.length === 0 ? <p>No accessible prepared operations.</p> : (
                        <ul>{queue.map(item => <li key={item.operationId}>
                            <strong>{operationLabels[item.operationType] || item.operationType}</strong>
                            {' · '}{item.subjectId}{' · '}{item.status}{' · '}
                            {item.signatureCount}/{item.requiredSignatureCount}
                            <button disabled={busy || disabled} onClick={() => {
                                setOperationId(item.operationId)
                                void loadOperation(item.operationId)
                            }}>Review</button>
                        </li>)}</ul>
                    ))}
                    <p className="muted">Up to 100 recent candidate records; authorization may narrow this list.</p>
                </>
            ) : <p className="muted">Operation queue is not available on this server.</p>}
            {live&&['officer','examiner'].includes(account.role)&&
                <button disabled={busy||disabled||!operationId.trim()} onClick={()=>void perform('prepare')}>Prepare entered draft on Preprod</button>}
            {message && <p role="status">{message}</p>}
            <form onSubmit={e => {
                e.preventDefault()
                void loadOperation()
            }}>
                <label>
                    Operation ID

                    <input
                        value={operationId}
                        placeholder="Enter operation ID"
                        maxLength={128}
                        required
                        disabled={busy || disabled}
                        onChange={e => {
                            setOperationId(e.target.value)
                            setOperation(null)
                            setError('')
                        }}
                    />
                </label>

                <button
                    type="submit"
                    disabled={
                        busy ||
                        disabled ||
                        !operationId.trim()
                    }
                >
                    {busy
                        ? 'Loading operation…'
                        : 'Review operation'}
                </button>
            </form>

            {error && (
                <p className="err" role="alert">
                    {error}
                </p>
            )}

            {operation && (
                <>
                    <h3>
                        {operationLabels[
                            operation.operationType
                        ] || operation.operationType}
                    </h3>

                    <dl>
                        <dt>Operation ID</dt>
                        <dd>{operation.operationId}</dd>

                        <dt>Subject</dt>
                        <dd>{operation.subjectId}</dd>

                        <dt>Transaction status</dt>
                        <dd><strong className="desk-status">{operation.status.replaceAll("_"," ")}</strong></dd>

                        <dt>Transaction ID</dt>
                        <dd className="mono gad-hash">
                            {operation.transactionId}
                            <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(operation.transactionId);setMessage('Transaction ID copied.')}catch{setError('Copy unavailable. Select the transaction ID to copy it manually.')}}}>Copy ID</button>
                        </dd>

                        <dt>Signatures</dt>
                        <dd>
                            <progress aria-label="Collected signatures" value={operation.signatureCount} max={operation.requiredSignatureCount||1}/> {operation.signatureCount}
                            {' / '}
                            {operation.requiredSignatureCount}
                        </dd>

                        <dt>Next signer</dt>
                        <dd>
                            {operation.nextSigner
                                ? roleLabels[
                                    operation.nextSigner
                                ] || operation.nextSigner
                                : 'None'}
                        </dd>
                    </dl>

                    <h4>Required approvals</h4>

                    <ul>
                        {operation.approvals.map(
                            approval => (
                                <li key={approval.role}>
                                    {roleLabels[
                                        approval.role
                                    ] || approval.role}
                                    {': '}
                                    {approval.signed
                                        ? 'Signed'
                                        : 'Pending'}
                                </li>
                            )
                        )}
                    </ul>

                    {operation.review && (
                        <>
                            <h4>Transaction details</h4>

                            <dl>
                                <dt>Network fee</dt>
                                <dd>
                                    {formatAda(
                                        operation.review
                                            .feeLovelace
                                    )}
                                </dd>

                                <dt>Valid from slot</dt>
                                <dd>
                                    {operation.review.validity
                                        .validFromSlot ?? 'None'}
                                </dd>

                                <dt>Valid until slot</dt>
                                <dd>
                                    {operation.review.validity
                                        .validUntilSlot ?? 'None'}
                                </dd>
                            </dl>

                            <details>
                                <summary>
                                    Transaction inputs, outputs
                                    and collateral
                                </summary>

                                <pre className="gad-role-event">
                                    {JSON.stringify(
                                        operation.review
                                            .transactionBody,
                                        null,
                                        2
                                    )}
                                </pre>
                            </details>

                            <details>
                                <summary>
                                    Previous blockchain state
                                </summary>

                                <pre className="gad-role-event">
                                    {JSON.stringify(
                                        operation.review
                                            .previousState,
                                        null,
                                        2
                                    )}
                                </pre>
                            </details>

                            <details>
                                <summary>
                                    Intended new state
                                </summary>

                                <pre className="gad-role-event">
                                    {JSON.stringify(
                                        operation.review
                                            .expectedState,
                                        null,
                                        2
                                    )}
                                </pre>
                            </details>

                            <p className="muted">
                                The intended state is not
                                a confirmed blockchain result.
                            </p>
                        </>
                    )}

                    {live&&['ACCEPT_EVIDENCE','ASSIGN_EXAMINER','RECORD_REPORT'].includes(operation.operationType)&&<>
                        {operation.status==='READY_FOR_SUBMISSION'&&account.role==='treasurer'&&
                            <button className="primary" disabled={busy||disabled} onClick={()=>void perform('submit')}>Submit signed transaction to Preprod</button>}
                        {['SUBMITTING','SUBMITTED','RECONCILIATION_REQUIRED','CONFIRMED'].includes(operation.status)&&
                            <button disabled={busy||disabled} onClick={()=>void perform('reconcile')}>Check confirmation and apply</button>}
                        {delivery&&operation.status==='APPLIED'&&((operation.operationType==='ACCEPT_EVIDENCE'&&account.role==='officer')||
                            (operation.operationType==='RECORD_REPORT'&&account.role==='supervisor'))&&
                            <button disabled={busy||disabled} onClick={()=>void perform('deliver')}>Send {operation.operationType==='ACCEPT_EVIDENCE'?'receipt':'report metadata'} to Police B</button>}
                    </>}
                    {operation.canSign && signingEnabled && operation.review ? (
                        <>
                            <label><input type="checkbox" checked={confirmedReview}
                                disabled={busy || disabled} onChange={e => setConfirmedReview(e.target.checked)} />
                                I reviewed the fee, outputs, collateral, and intended state change.
                            </label>
                            <button className="primary" disabled={busy || disabled || !confirmedReview}
                                onClick={() => void approve()}>Approve and sign with 1AM</button>
                        </>
                    ) : operation.canSign ? (
                        <p role="status">Awaiting your signature. Signing is disabled in this workspace.</p>
                    ) : (
                        <p>
                            Signing is not currently
                            available to this account.
                        </p>
                    )}
                </>
            )}
        </section>
    )
}
