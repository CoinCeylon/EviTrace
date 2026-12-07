import { useState, useRef } from 'react'
import { Dialog } from './Dialog'
import { Attachments, ReceiptPanel, type TxProps } from './GadPanels'
import { examinationRef, type Receipt, type Attachment } from './gadServices'
import { RejectionForm } from './RejectionForm'
import {
  InspectionForm,
  blankInspection,
  inspectionChanged,
  canSaveInspection,
  type Inspection,
} from './InspectionForm'
import { examLabel, type Examination } from './ExaminationQueueItem'
import {
  acceptanceBlockers,
  statusLabel,
  resultLabel,
  type Transfer,
  type Decision,
  type DecisionInput,
} from './model'

type Props = TxProps & {
  officerRef: string
  receipt?: Receipt
  attachments: Attachment[]
  onAttachment: (a:Attachment)=>void
  item: Transfer
  saved?: Inspection
  decision?: Decision
  exam?: Examination
  back: () => void
  backLabel: string
  draft: Inspection
  onDraft: (value: Inspection) => void
  queue: () => void
  save: (value: Inspection) => void
  decide: (value: DecisionInput) => void
}
export function Review({
  item,
  officerRef,
  receipt,
  attachments,
  onAttachment,
  transactions,
  onTransaction,
  saved,
  decision,
  exam,
  back,
  backLabel,
  draft,
  onDraft,
  queue,
  save,
  decide,
}: Props) {
  const [step, setStep] = useState<string | null>(
    decision || saved ? 'decision' : 'checks',
  )
  const [modal, setModal] = useState<'accept' | 'reject' | null>(null)
  const checksRef = useRef<HTMLButtonElement>(null)
  const issues = item.checks.filter((c) => c.result !== 'pass')
  const blockers = acceptanceBlockers(item, saved)
  const dirty = inspectionChanged(draft, saved ?? blankInspection)
  const ready = !!saved && !dirty && step !== 'inspect' && !blockers.length && !decision
  const status = decision?.decision ?? 'AWAITING_ACCEPTANCE'
  const state = decision
    ? 'Decision recorded'
    : saved && dirty
      ? 'Inspection changed. Save to continue.'
      : !saved
        ? 'Save the inspection first.'
        : blockers.length
          ? 'Acceptance blocked'
          : 'Ready for acceptance review'
  const stepBack = () => {
    if (step === 'decision') setStep(saved ? 'inspect' : 'checks')
    else if (step === 'inspect') setStep('checks')
    else back()
  }
  const stepBackLabel = step === 'decision' ? (saved ? 'inspection' : 'digital checks') : step === 'inspect' ? 'digital checks' : backLabel
  const toggle = (id: string) => setStep(step === id ? null : id)
  const title = (id: string, text: string, locked = false) => (
    <h2>
      <button
        className="stepbtn"
        ref={id === 'checks' ? checksRef : undefined}
        disabled={locked}
        aria-expanded={step === id}
        onClick={() => toggle(id)}
      >
        {text}
        <span aria-hidden="true">{locked ? '⌑' : step === id ? '−' : '+'}</span>
      </button>
    </h2>
  )
  const stages = [
    'Received',
    ...(saved || status !== 'REJECTED' ? ['Inspected'] : []),
    ...(status === 'REJECTED'
      ? ['Rejected']
      : ['Decided', 'Examined', 'Reported']),
  ]
  const finished =
    status === 'REJECTED'
      ? stages.length
      : exam?.status === 'Report Issued'
        ? 5
        : exam?.status === 'Completed'
          ? 4
          : decision
            ? 3
            : saved
              ? 2
              : 1
  return (
    <article className="review">
      <header className="reviewhead">
        <nav className="breadcrumb" aria-label="Breadcrumb"><button type="button" onClick={back}>← Back to {backLabel}</button><span>{backLabel}</span><span aria-hidden="true">›</span><span aria-current="page">{item.transferId}</span></nav>
        <h1 tabIndex={-1}>{item.description}</h1>
        <p className="mono">
          {item.transferId} · {item.caseId} · {item.evidenceId} · Expected seal{' '}
          {item.expectedSeal}
        </p>
        <div className="chips">
          <span className={'badge ' + status.toLowerCase()}>
            ● Transfer: {statusLabel[status]}
          </span>
          <span className="badge exam">
            ▢ Exam: {exam ? examLabel[exam.status] : 'Not started'}
          </span>
        </div>
        <ol className="progress" aria-label="Transfer journey">
          {stages.map((s, i) => (
            <li key={s} aria-current={i === finished ? 'step' : undefined}>
              {i < finished ? '✓ ' : ''}
              {s}
            </li>
          ))}
        </ol>
      </header>
      {issues.length > 0 && (
        <button
          className="warning banner"
          onClick={() => {
            setStep('checks')
            checksRef.current?.focus()
            checksRef.current?.scrollIntoView({ block: 'center' })
          }}
        >
          ▲ {issues.length} digital checks need attention.{' '}
          {decision ? 'View results' : 'You can still reject manually.'}
        </button>
      )}
      <section className="card">
        {title('checks', '1. Verify digital checks')}
        <div className="chips">
          {item.checks.map((c) => (
            <span
              className={c.result === 'pass' ? 'badge ok' : c.result === 'mismatch' ? 'badge rejected' : c.result === 'unavailable' ? 'badge unavailable' : 'badge warning'}
              key={c.name}
            >
              {c.result === 'pass' ? '✓' : '▲'} {c.name} ·{' '}
              {resultLabel[c.result]}
            </span>
          ))}
        </div>
        <ul>
          {(step === 'checks' ? item.checks : []).map((c) => (
            <li key={c.name}>
              <strong>{c.name}</strong> — {c.message}
            </li>
          ))}
        </ul>
        {step === 'checks' && (
          <section>
            <h3>Evidence file</h3>
            <h4>Custody history</h4>
            <ol>
              {item.custodyHistory.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <Attachments names={item.attachedFiles} files={attachments} onAdd={onAttachment} canUpload={!decision || decision.decision==='ACCEPTED'}/>
          </section>
        )}
      </section>
      <section className="card">
        {title('inspect', '2. Inspect the item')}
        {saved && (
          <p>
            Saved: {saved.sealNumber || 'No seal number'}{' '}
            {saved.sealNumber === item.expectedSeal
              ? 'matches'
              : 'does not match'}
            , package {saved.condition.toLowerCase()}.{' '}
            {!decision && step !== 'inspect' && (
              <button onClick={() => setStep('inspect')}>Edit</button>
            )}
          </p>
        )}
        {step === 'inspect' && !decision && (
          <InspectionForm
            transferId={item.transferId}
            expectedSeal={item.expectedSeal}
            saved={saved}
            draft={draft}
            onDraft={(value) => {
              onDraft(value)
              setModal(null)
            }}
            onSave={(v) => {
              save(v)
              setStep('decision')
            }}
          />
        )}
        {step === 'inspect' && decision && (
          <p>
            {saved
              ? 'The recorded decision includes this inspection.'
              : 'No inspection was recorded.'}
          </p>
        )}
      </section>
      <section className="card">
        {title('decision', '3. Decide', !saved && !decision)}
        <p role="status">{state}</p>
        {step === 'decision' &&
          saved &&
          !decision &&
          !dirty &&
          (blockers.length ? (
            <ul className="blockers">
              {blockers.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : (
            saved.condition === 'Damaged' && (
              <p className="badge warning">
                ▲ Damaged outer package. Your saved note will accompany this
                decision.
              </p>
            )
          ))}
        {decision && (
          <section className="outcome">
            <h3>{status === 'ACCEPTED' ? '✓ Accepted' : '× Rejected'}</h3>
            <p>
              {item.transferId} · {item.evidenceId} · {decision.officerRef}
            </p>
            <p>Decision time (UTC): {decision.decidedAt}</p>
            {saved && (
              <p>
                Package {saved.condition} · Seal {saved.sealCondition} ·{' '}
                {saved.sealNumber || 'No number'} ·{' '}
                {saved.discrepancy || 'No observations'}
              </p>
            )}
            {receipt && <ReceiptPanel receipt={receipt} transactions={transactions} onTransaction={onTransaction}/>}
            {decision.decision === 'REJECTED' && (
              <p>Reason: {decision.reason}</p>
            )}
          </section>
        )}
      </section>
      <footer className="actionbar">
        <strong>{state}</strong>
        <div className="btns">
          <button type="button" className="outline" onClick={stepBack}>← Back to {stepBackLabel}</button>
          {decision ? (
            status === 'ACCEPTED' && (
              <button className="primary" onClick={queue}>
                Open examiner assignments
              </button>
            )
          ) : (
            <>
              {step === 'inspect' && (!saved || dirty) ? (
                <button
                  className="primary"
                  form="inspection-form"
                  disabled={!canSaveInspection(draft, saved)}
                >
                  Save inspection
                </button>
              ) : !saved || dirty ? (
                <button className="primary" onClick={() => setStep('inspect')}>
                  Open inspection
                </button>
              ) : (
                ready && (
                  <button
                    className="primary"
                    onClick={() => setModal('accept')}
                  >
                    {saved.condition === 'Damaged'
                      ? 'Continue with saved note'
                      : 'Review acceptance'}
                  </button>
                )
              )}
              <button
                className="danger-outline"
                onClick={() => setModal('reject')}
              >
                Reject transfer…
              </button>
            </>
          )}
        </div>
      </footer>
      {modal === 'accept' && ready && saved && (
        <Dialog title="Review acceptance" close={() => setModal(null)}>
          <h2>Review acceptance</h2>
          <p>
            {item.description} · {item.transferId} · {item.caseId} ·{' '}
            {item.evidenceId}
          </p>
          <p>
            Expected {item.expectedSeal} · Observed {saved.sealNumber}
          </p>
          <p>
            Package {saved.condition} · Seal {saved.sealCondition}
          </p>
          <p>Receiving officer: {officerRef} · Examination reference: {examinationRef(item.transferId)} (local demo)</p>
          <p>Note: {saved.discrepancy || 'None recorded'}</p>
          <div className="btns">
            <button
              className="primary"
              onClick={() => {
                if (ready) {
                  decide({
                    transferId: item.transferId,
                    evidenceId: item.evidenceId,
                    decision: 'ACCEPTED',
                  })
                  setModal(null)
                  setStep('decision')
                }
              }}
            >
              Confirm acceptance
            </button>
            <button
              onClick={() => {
                setModal(null)
                setStep('inspect')
                requestAnimationFrame(() =>
                  document.getElementById('obs')?.focus(),
                )
              }}
            >
              Edit inspection
            </button>
            <button type="button" onClick={() => setModal(null)}>← Back to decision</button>
          </div>
        </Dialog>
      )}
      {modal === 'reject' && !decision && (
        <RejectionForm
          transferId={item.transferId}
          evidenceId={item.evidenceId}
          onConfirm={(d) => {
            decide(d)
            setModal(null)
            setStep('decision')
          }}
          onCancel={() => setModal(null)}
        />
      )}
    </article>
  )
}
