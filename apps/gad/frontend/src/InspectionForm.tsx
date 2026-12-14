import type { FormEvent } from 'react'

export type Inspection = {
  condition: string
  sealCondition: string
  sealNumber: string
  discrepancy: string
}

export const blankInspection: Inspection = {
  condition: '',
  sealCondition: '',
  sealNumber: '',
  discrepancy: '',
}

export function inspectionChanged(a: Inspection, b: Inspection) {
  return (
    a.condition !== b.condition ||
    a.sealCondition !== b.sealCondition ||
    a.sealNumber !== b.sealNumber ||
    a.discrepancy !== b.discrepancy
  )
}

export function canSaveInspection(draft: Inspection, saved?: Inspection) {
  const requiresNote =
    draft.condition === 'Damaged' || draft.sealCondition === 'Broken'
  return (
    inspectionChanged(draft, saved ?? blankInspection) &&
    !!draft.condition &&
    !!draft.sealCondition &&
    (!requiresNote || !!draft.discrepancy.trim())
  )
}

type InspectionFormProps = {
  transferId: string
  expectedSeal: string
  saved?: Inspection
  draft: Inspection
  onDraft: (draft: Inspection) => void
  onSave: (inspection: Inspection) => void
}

export function InspectionForm({
  transferId,
  expectedSeal,
  saved,
  draft,
  onDraft,
  onSave,
}: InspectionFormProps) {
  const hasChanges = inspectionChanged(draft, saved ?? blankInspection)
  const noteRequired =
    draft.condition === 'Damaged' || draft.sealCondition === 'Broken'
  const missingNote = noteRequired && draft.discrepancy.trim() === ''
  const typed = draft.sealNumber.trim()
  const matches = typed === expectedSeal
  const canSave = canSaveInspection(draft, saved)

  let sealNote = 'Enter the observed seal number.'
  let tone = 'neutral'
  if (typed) {
    tone = matches ? 'ok' : 'bad'
    const word = matches ? 'Matches expected' : 'Does not match'
    sealNote = hasChanges
      ? `${word} (not saved)`
      : `Saved: ${matches ? 'matches' : 'does not match'}`
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    const inspection: Inspection = {
      ...draft,
      sealNumber: typed,
      discrepancy: draft.discrepancy.trim(),
    }
    onSave(inspection)
    onDraft(inspection)
  }

  return (
    <section className="card inspect" id="inspection">
      <div className="sec-head">
        <h3>Physical inspection</h3>
        <span className={`pill ${hasChanges ? 'info' : saved ? 'ok' : 'info'}`}>
          {hasChanges ? 'Unsaved changes' : saved ? 'Saved' : 'Not saved yet'}
        </span>
      </div>
      <form
        id="inspection-form"
        aria-label={`Inspection for ${transferId}`}
        onSubmit={save}
      >
        <fieldset className="inspection-group">
          <legend>Compare seal numbers</legend>
          <div className="compare">
            <div className="expected">
              <span className="lab">Seal recorded by Police B</span>
              <output className="seal mono">{expectedSeal}</output>
            </div>
            <span className="eq" aria-hidden="true">
              ↔
            </span>
            <div className="observed">
              <label htmlFor="obs" className="lab">
                Seal number you observed
              </label>
              <input
                id="obs"
                className="mono"
                autoComplete="off"
                value={draft.sealNumber}
                placeholder="Enter seal number"
                onChange={(e) =>
                  onDraft({ ...draft, sealNumber: e.target.value })
                }
              />
            </div>
            <p className={`seal-status ${tone}`} role="status">
              {sealNote}
            </p>
          </div>
        </fieldset>
        <fieldset className="inspection-group">
          <legend>Record the condition</legend>
          <div className="two">
            <label>
              Outer package condition (required)
              <select
                value={draft.condition}
                onChange={(e) =>
                  onDraft({ ...draft, condition: e.target.value })
                }
              >
                <option value="">Choose a condition</option>
                <option value="Intact">Intact</option>
                <option value="Damaged">Damaged</option>
              </select>
            </label>
            <label>
              Seal condition (required)
              <select
                value={draft.sealCondition}
                onChange={(e) =>
                  onDraft({ ...draft, sealCondition: e.target.value })
                }
              >
                <option value="">Choose a seal condition</option>
                <option value="Intact">Intact</option>
                <option value="Broken">Broken</option>
              </select>
            </label>
          </div>

          <label>
            Discrepancy or observations{' '}
            {noteRequired ? '(required)' : '(optional)'}
            <textarea
              rows={3}
              value={draft.discrepancy}
              aria-describedby={missingNote ? 'note-err' : undefined}
              aria-invalid={missingNote || undefined}
              onChange={(e) =>
                onDraft({ ...draft, discrepancy: e.target.value })
              }
              placeholder="Describe what you saw."
            />
          </label>
          {missingNote && (
            <p id="note-err" className="err">
              Describe the package damage or broken seal before saving.
            </p>
          )}
        </fieldset>
        <div className="save-row">
          <span role="status" className="muted">
            {hasChanges
              ? 'Not saved yet. Saving does not accept or reject the transfer.'
              : saved
                ? 'Practice inspection saved for this transfer.'
                : 'No inspection saved yet.'}
          </span>
        </div>
      </form>
    </section>
  )
}
