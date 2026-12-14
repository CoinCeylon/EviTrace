import { useState } from 'react'
import { Dialog } from './Dialog'

export type PracticeRejection = {
  transferId: string
  evidenceId: string
  decision: 'REJECTED'
  reason: string
}

type RejectionFormProps = {
  transferId: string
  evidenceId: string
  onCancel: () => void
  onConfirm: (decision: PracticeRejection) => void
}

export function RejectionForm({
  transferId,
  evidenceId,
  onConfirm,
  onCancel,
}: RejectionFormProps) {
  const [step, setStep] = useState<'edit' | 'review'>('edit')
  const [reason, setReason] = useState('')
  const writtenReason = reason.trim()

  if (step === 'edit') {
    return (
      <Dialog title="Reject transfer" close={onCancel}>
        <section className="panel reject">
          <h3>Reject {transferId}</h3>
          <label>
            Reason for rejection (required)
            <textarea
              rows={3}
              value={reason}
              aria-describedby="reason-hint"
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe what you observed."
            />
          </label>
          <p id="reason-hint" className={writtenReason ? 'muted' : 'err'}>
            {writtenReason
              ? 'Police B will receive this reason when signed delivery is connected.'
              : 'Write a reason before you can review the rejection.'}
          </p>
          <div className="btns">
            <button
              type="button"
              className="danger-outline"
              disabled={!writtenReason}
              onClick={() => setStep('review')}
            >
              Review rejection
            </button>
            <button type="button" onClick={onCancel}>
              ← Back to transfer review
            </button>
          </div>
        </section>
      </Dialog>
    )
  }

  return (
    <Dialog title="Reject transfer" close={onCancel}>
      <section className="panel reject">
        <h3>Review rejection</h3>
        <p>
          Transfer: {transferId} · Evidence: {evidenceId}
        </p>
        <p>Decision: Reject</p>
        <p>Reason for Police B: {writtenReason}</p>
        <div className="btns">
          <button
            type="button"
            className="danger"
            disabled={!writtenReason}
            onClick={() =>
              writtenReason &&
              onConfirm({
                transferId,
                evidenceId,
                decision: 'REJECTED',
                reason: writtenReason,
              })
            }
          >
            Confirm rejection
          </button>
          <button type="button" onClick={() => setStep('edit')}>
            ← Back to edit reason
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </section>
    </Dialog>
  )
}
