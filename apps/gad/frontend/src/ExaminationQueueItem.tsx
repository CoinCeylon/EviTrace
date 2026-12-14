import { useState } from 'react'
import { Dialog } from './Dialog'
import { CheckCopy, FileActions, ReportMetadata, TransactionPanel, type TxProps } from './GadPanels'
import { examinationRef, type Report } from './gadServices'

export type Examination =
  | { status: 'Pending examination' }
  | { status: 'Under Examination'; startedAt: string }
  | { status: 'Completed'; startedAt: string; completedAt: string }
  | {
      status: 'Report Issued'
      startedAt: string
      completedAt: string
      issuedAt: string
      report: Report
    }

export const examLabel: Record<Examination['status'], string> = {
  'Pending examination': 'Pending examination',
  'Under Examination': 'Under examination',
  Completed: 'Completed',
  'Report Issued': 'Report issued',
}

type Info = { transferId: string; caseId: string; evidenceId: string; description: string; officerRef: string }

function ReportPreview({report,onConfirm,onCancel}: {report:Report;onConfirm:()=>void;onCancel:()=>void}) {
  return <Dialog title="Practice report preview" close={onCancel} className="gad-report-dialog"><h3>Practice report preview</h3><p className="practice-note">Fictional PDF generated on the server. Confirm issuance to record the exact same bytes and SHA-256 hash.</p><ReportMetadata report={report}/><FileActions file={report.file} name={report.reportId+'.pdf'}/><div className="btns"><button className="primary" onClick={onConfirm}>Confirm issuance</button><button onClick={onCancel}>← Back to examination</button></div></Dialog>
}

function ReportAccess({report,issuedAt,transferId,...tx}: TxProps & {report:Report;issuedAt:string;transferId:string}) {
  const [open,setOpen]=useState(false)
  return <section className="report-access"><h4>Issued report access</h4><p className="muted">Officer access is enforced by the backend. Sign in separately as Recipient A or B to test recipient permissions.</p>{!open&&<button onClick={()=>setOpen(true)}>Open issued report</button>}{open&&<div className="report"><h4>Issued demo report</h4><p>Issued (UTC): {issuedAt}</p><ReportMetadata report={report}/><FileActions file={report.file} name={report.reportId+'.pdf'}/><CheckCopy sha256={report.sha256}/><TransactionPanel event={transferId+'-REPORT'} label="Report issuance" {...tx}/><button onClick={()=>setOpen(false)}>← Back to report access</button></div>}</section>
}

export function IssuedReport({report,issuedAt,transferId,...tx}: TxProps & {report:Report;issuedAt:string;transferId:string}) {return <ReportAccess report={report} issuedAt={issuedAt} transferId={transferId} {...tx}/>}

type Props = Info & TxProps & {
  acceptedAt: string
  exam: Examination
  onExam: (next: Examination) => void
  onOpen: () => void
  onPreview: () => Promise<Report>
}

export function ExaminationQueueItem({
  acceptedAt,
  exam,
  onExam,
  onOpen,
  onPreview,
  transactions,
  onTransaction,
  ...info
}: Props) {
  const [reviewing, setReviewing] = useState<Report | null>(null)
  const [generating,setGenerating] = useState(false)
  const [error,setError] = useState('')
  const now = () => new Date().toISOString()

  return (
    <li className="card queue-item">
      <div className="q-head">
        <div>
          <h3>
            <span className="mono">{info.evidenceId}</span> · {info.description}
          </h3>
          <p className="muted">
            <span className="mono">{info.caseId}</span> · {examinationRef(info.transferId)} · Accepted{' '}
            <time dateTime={acceptedAt}>{acceptedAt}</time> UTC
          </p>
        </div>
        <span className="badge accepted">● Transfer: Accepted</span>
        <span className="badge exam" role="status">
          <span aria-hidden="true">▢</span> Exam: {examLabel[exam.status]}
        </span>
      </div>

      <ol className="times">
        {exam.status !== 'Pending examination' && (
          <li>
            Examination started (UTC):{' '}
            <time dateTime={exam.startedAt}>{exam.startedAt}</time>
          </li>
        )}
        {(exam.status === 'Completed' || exam.status === 'Report Issued') && (
          <li>
            Examination completed (UTC):{' '}
            <time dateTime={exam.completedAt}>{exam.completedAt}</time>
          </li>
        )}
        {exam.status === 'Report Issued' && (
          <li>
            Report issued (UTC):{' '}
            <time dateTime={exam.issuedAt}>{exam.issuedAt}</time>
          </li>
        )}
      </ol>

      <div className="btns">
        {exam.status === 'Pending examination' && (
          <button
            type="button"
            className="primary"
            onClick={() =>
              onExam({ status: 'Under Examination', startedAt: now() })
            }
          >
            Start examination
          </button>
        )}
        {exam.status === 'Under Examination' && (
          <button
            type="button"
            className="primary"
            onClick={() =>
              onExam({
                status: 'Completed',
                startedAt: exam.startedAt,
                completedAt: now(),
              })
            }
          >
            Complete examination
          </button>
        )}
        {exam.status === 'Completed' && (
          <button
            type="button"
            className="primary"
            disabled={generating}
            onClick={async () => { setGenerating(true);setError('');try {setReviewing(await onPreview())}catch(e){setError(e instanceof Error ? e.message : 'Report generation failed.')}finally{setGenerating(false)} }}
          >
            {generating ? 'Generating PDF…' : 'Preview report'}
          </button>
        )}
        <button type="button" onClick={onOpen}>
          Open original transfer
        </button>
      </div>

      {error && <p role="alert" className="err">{error}</p>}
      {exam.status !== 'Pending examination' && <TransactionPanel event={info.transferId+'-EXAM'} label="Examination started" transactions={transactions} onTransaction={onTransaction}/>}
      {exam.status === 'Completed' && reviewing && (
        <ReportPreview
          report={reviewing}
          onCancel={() => setReviewing(null)}
          onConfirm={() => {
            onExam({ ...exam, status: 'Report Issued', issuedAt: now(), report: reviewing })
            setReviewing(null)
          }}
        />
      )}
      {exam.status === 'Report Issued' && (
        <>
          <ReportAccess report={exam.report} issuedAt={exam.issuedAt} transferId={info.transferId} transactions={transactions} onTransaction={onTransaction} />
          <p className="practice-note">
            Fictional PDF stored encrypted on the server. Cardano remains simulated.
          </p>
        </>
      )}
    </li>
  )
}
