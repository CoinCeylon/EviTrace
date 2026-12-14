import { CardanoSession } from './CardanoSession'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { IssuedReport, type Examination } from './ExaminationQueueItem'
import { blankInspection, inspectionChanged, type Inspection } from './InspectionForm'
import { Review } from './Review'
import { Dialog } from './Dialog'
import {
  statusLabel,
  type Status,
  type Decision,
  type DecisionInput,
  type Transfer,
} from './model'
import './gad.css'
import './gad-extra.css'
import './gad-roles.css'
import { AdminDashboard, WalletDashboard } from './WalletDashboards'
import { AssignmentDesk, ExaminerDashboard, SupervisorDashboard } from './RoleDashboard'
import { PracticeSignIn, RecipientWorkspace } from './GadSession'
import { api, mutate, getFile, encodeFile, type Row, type User } from './gadBackend'
import { type Receipt, type Attachment, type Transaction } from './gadServices'
import './desk.css'

type Page = 'inbox' | 'queue' | 'reports'
type Tab = Status | 'all'
type CheckFilter = 'all' | 'attention' | 'passed'
const tabs: Tab[] = ['AWAITING_ACCEPTANCE', 'ACCEPTED', 'REJECTED', 'all']
const issues = (item: Transfer) =>
  item.checks.filter((c) => c.result !== 'pass').length
function Icon({ name }: { name: 'menu' | 'inbox' | 'queue' | 'search' | 'next' | 'reports' }) {
  const paths = {
    reports: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8',
    search: 'M15 15l6 6 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
    next: 'm9 5 7 7-7 7',
    menu: 'M3 6h18M3 12h18M3 18h18',
    inbox: 'M3 14l3-9h12l3 9v5H3z M3 14h5l2 2h4l2-2h5',
    queue: 'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
  }
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function App({officerRef,onSignOut,onWallet}: {officerRef:string;onSignOut:(reason:string)=>void;onWallet:()=>void}) {
  const [workflow,setWorkflow]=useState<Record<string,Row>>({})
  const [items,setItems]=useState<Row['item'][]>([])
  const [loading,setLoading]=useState(true),[serverError,setServerError]=useState(''),[busy,setBusy]=useState(false)
  const lock=useRef(false), fileCache=useRef(new Map<string,Blob>())
  const [receipts,setReceipts] = useState<Record<string,Receipt>>({})
  const [attachments,setAttachments] = useState<Record<string,Attachment[]>>({})
  const [transactions,setTransactions] = useState<Record<string,Transaction>>({})
  const onTransaction = (event:string,value:Transaction) => { const id=event.replace(/-(RECEIPT|EXAM|REPORT)$/,''); void run(()=>mutate(id,'transactions/'+event,{status:value.status})) }
  const [reportsReturn,setReportsReturn] = useState<Page>('inbox')
  const [signOut,setSignOut] = useState(false)
  useEffect(()=>{const timer=window.setTimeout(()=>onSignOut('Demo session expired. Server records remain saved.'),30*60*1000);return ()=>window.clearTimeout(timer)},[onSignOut])
  const [page, setPage] = useState<Page>('inbox')
  const [tab, setTab] = useState<Tab>('AWAITING_ACCEPTANCE')
  const [query, setQuery] = useState('')
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [checkFilter, setCheckFilter] = useState<CheckFilter>('all')
  const [caseFilter, setCaseFilter] = useState('all')
  const [sort, setSort] = useState('attention')
  const [id, select] = useState<string | null>(null)
  const [collapsed, collapse] = useState(() => window.matchMedia('(max-width:1099px)').matches)
  useEffect(() => {
    const narrow = window.matchMedia('(max-width:1099px)')
    const sync = () => collapse(narrow.matches)
    narrow.addEventListener('change', sync)
    return () => narrow.removeEventListener('change', sync)
  }, [])
  const [drawer, setDrawer] = useState(false)
  const [toast, notify] = useState('')
  const [decisions, setDecisions] = useState<Partial<Record<string, Decision>>>(
    {},
  )
  const [inspections, setInspections] = useState<
    Partial<Record<string, Inspection>>
  >({})
  const [drafts, setDrafts] = useState<Partial<Record<string, Inspection>>>({})
  const [exams, setExams] = useState<Partial<Record<string, Examination>>>({})
  const scroll = useRef(0),
    origin = useRef<string | null>(null)
  const originPage = useRef<Page>('inbox')
  const [queueReturnId, setQueueReturnId] = useState<string | null>(null)
  const [showSimulation, setShowSimulation] = useState(false)
  async function apply(row:Row) {
    const id=row.item.transferId
    setWorkflow(prev=>({...prev,[id]:row}))
    const files=await Promise.all(row.documents.map(async d=>{let file=fileCache.current.get(d.id);if(!file){file=await getFile(id,d.id);fileCache.current.set(d.id,file)}return {...d,file}}))
    let exam=row.exam
    if(exam?.status==='Report Issued'&&row.report){let file=fileCache.current.get(row.report.document.id);if(!file){file=await getFile(id,row.report.document.id);fileCache.current.set(row.report.document.id,file)}const {document,...meta}=row.report;exam={...exam,report:{...meta,file}}}
    setItems(prev=>[...prev.filter(i=>i.transferId!==id),row.item])
    setAttachments(prev=>({...prev,[id]:files}));setTransactions(prev=>({...prev,...row.transactions}))
    setInspections(prev=>({...prev,[id]:row.inspection??undefined}));setDecisions(prev=>({...prev,[id]:row.decision??undefined}));setExams(prev=>({...prev,[id]:exam??undefined}))
    if(row.receipt)setReceipts(prev=>({...prev,[id]:row.receipt!}))
  }
  async function load(){setLoading(true);setServerError('');try{const rows=await api<Row[]>('/transfers/incoming');for(const row of rows)await apply(row)}catch(e){setServerError(String(e))}finally{setLoading(false)}}
  useEffect(()=>{void load()},[])
  async function run(action:()=>Promise<Row>){if(lock.current){setServerError('Another request is in progress. Wait for it to finish and retry.');return}lock.current=true;setBusy(true);setServerError('');try{const row=await action();await apply(row);return row}catch(e){setServerError(String(e)+' — reload if the server recorded the action.');return undefined}finally{lock.current=false;setBusy(false)}}
  const received=Object.fromEntries(items.map(i=>[i.transferId,i.receivedAt]))
  const status = (i: Transfer): Status =>
    decisions[i.transferId]?.decision ?? 'AWAITING_ACCEPTANCE'
  const count = (t: Tab) =>
    items.filter((i) => t === 'all' || status(i) === t).length
  const matches = (i: Transfer) =>
    [i.transferId, i.caseId, i.evidenceId, i.description]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  const rows = items
    .filter((i) => (tab === 'all' || status(i) === tab) && matches(i))
    .filter(i => (caseFilter === 'all' || i.caseId === caseFilter) && (checkFilter === 'all' || (checkFilter === 'attention' ? issues(i) > 0 : issues(i) === 0)))
    .sort((a, b) => sort === 'attention' ? issues(b) - issues(a) : sort === 'newest' ? (received[b.transferId] ?? '').localeCompare(received[a.transferId] ?? '') : (received[a.transferId] ?? '').localeCompare(received[b.transferId] ?? ''))
  const preview = rows.find(i => i.transferId === previewId) ?? rows[0]
  const cases = [...new Set(items.map(i => i.caseId))].sort()
  const progress = (i: Transfer) => decisions[i.transferId] ? 'Decision recorded' : drafts[i.transferId] && inspectionChanged(drafts[i.transferId]!, inspections[i.transferId] ?? blankInspection) ? 'Inspection in progress' : inspections[i.transferId] ? 'Inspection saved' : 'Not inspected'
  const attention = items.filter(item => status(item) === 'AWAITING_ACCEPTANCE' && issues(item) > 0).length
  const accepted = items.filter((i) => status(i) === 'ACCEPTED')
  const issued = accepted.filter(i=>exams[i.transferId]?.status==='Report Issued')
  const current = items.find((i) => i.transferId === id)
  const pending = count('AWAITING_ACCEPTANCE')
  useEffect(() => {
    document.title = current
      ? current.transferId + ' · EviTrace'
      : page === 'reports' ? 'Issued reports · EviTrace' : page === 'queue'
        ? 'Examiner assignments · EviTrace'
        : 'Inbox (' + pending + ') · EviTrace'
  }, [current, page, pending])
  function open(i: Transfer) {
    if (!id) {
      originPage.current = page
      setPreviewId(i.transferId)
      scroll.current = window.scrollY
      origin.current = i.transferId
    }
    setPage('inbox')
    select(i.transferId)
    window.scrollTo(0, 0)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('.reviewhead h1')?.focus(),
    )
  }
  function back() {
    select(null)
    setPage(originPage.current)
    requestAnimationFrame(() => {
      ;(
        (originPage.current === 'queue' ? document.getElementById('queue-heading') : originPage.current === 'reports' ? document.getElementById('reports-heading') : document.getElementById('row-' + origin.current)) ??
        document.getElementById('inbox-heading')
      )?.focus({ preventScroll: true })
      window.scrollTo(0, scroll.current)
    })
  }
  function navigate(p: Page, fromReview: string | null = null) {
    if(p==='reports' && page!=='reports') setReportsReturn(page)
    setQueueReturnId(p === 'queue' ? fromReview : null)
    select(null)
    setPage(p)
    setDrawer(false)
    window.scrollTo(0, 0)
  }
  function backFromQueue() {
    const previous = items.find(i => i.transferId === queueReturnId)
    setQueueReturnId(null)
    if (!previous) {
      navigate('inbox')
      requestAnimationFrame(() => document.getElementById('inbox-heading')?.focus())
      return
    }
    originPage.current = 'inbox'
    origin.current = previous.transferId
    setPage('inbox')
    select(previous.transferId)
    window.scrollTo(0, 0)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.reviewhead h1')?.focus())
  }
  function decide(d: DecisionInput) {
    if(decisions[d.transferId])return
    void run(()=>mutate(d.transferId,'decision',d.decision==='ACCEPTED'?{decision:d.decision,inspection:inspections[d.transferId]}:{decision:d.decision,reason:d.reason})).then(row=>{if(row)notify(d.transferId+' decision saved on server.')})
  }
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 6000)
      return () => clearTimeout(timer)
    }
  }, [toast])
  function destinations() {
    return (['inbox', 'queue', 'reports'] as const).map((p) => {
      const label = p === 'inbox' ? 'Transfers' : p === 'queue' ? 'Examiner assignments' : 'Issued reports',
        n = p === 'inbox' ? count('AWAITING_ACCEPTANCE') : p === 'queue' ? accepted.length : issued.length
      return (
        <button
          key={p}
          title={label + ' (' + n + ')'}
          aria-label={label + ' (' + n + ')'}
          aria-current={page === p ? 'page' : undefined}
          onClick={() => navigate(p)}
        >
          <Icon name={p} />
          <span>{label}</span>
          <b>{n}</b>
        </button>
      )
    })
  }
  return (
    <>
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <header className="top">
        <button
          aria-label="Workspace menu"
          aria-expanded={
            window.matchMedia('(max-width:767px)').matches ? drawer : !collapsed
          }
          onClick={() =>
            window.matchMedia('(max-width:767px)').matches
              ? setDrawer(true)
              : collapse(!collapsed)
          }
        >
          <Icon name="menu" />
        </button>
        <b className="brand"><span aria-hidden="true">E</span>EviTrace · GAD Officer</b>
        <label className="search">
          <Icon name="search" /><span className="sr">Search transfers</span>
          <input
            type="search"
            value={query}
            placeholder="Search by ID or item name"
            onChange={(e) => {
              setQuery(e.target.value)
            }}
          />
        </label>
        <span className="officer mono">{officerRef}</span>
        <button className="gad-signout" disabled={busy||loading} onClick={()=>void load()}>Refresh records</button><button className="gad-signout" onClick={onWallet}>Wallet transactions</button><button className="gad-signout" onClick={()=>setSignOut(true)}>Sign out</button>
        <span className="practice badge"><span aria-hidden="true">ⓘ</span> Local demo</span>
      </header>
      <section className="strip">
        <span><strong>Local backend demo:</strong> records are saved on the local server; Police B and Cardano remain demo fixtures.</span>
        <button className="simulation-toggle" onClick={() => setShowSimulation(true)}>What is simulated?</button>
      </section>
      <div className={'shell ' + (collapsed ? 'compact' : '')}>
        <nav className="rail" aria-label="Workspace">
          {destinations()}
          <button className="rail-help" onClick={() => setShowSimulation(true)}>ⓘ <span>What is simulated?</span></button>
        </nav>
        <main id="main" tabIndex={-1}>
          {serverError&&<p role="alert" className="err">{serverError} <button onClick={()=>location.reload()}>Reload workspace</button></p>}
          {busy&&<p role="status">Saving to GAD backend…</p>}
          {loading&&<p role="status">Loading records from GAD backend…</p>}
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
          <div hidden={page !== 'inbox'}>
            <>{!loading && <>
              {current ? (
                <Review
                  key={current.transferId}
                  item={current}
                  officerRef={officerRef}
                  receipt={receipts[current.transferId]}
                  attachments={attachments[current.transferId] ?? []}
                  onAttachment={a=>{void run(async()=>mutate(current.transferId,'documents',{name:a.name,type:a.file.type,base64:await encodeFile(a.file)}))}}
                  transactions={transactions}
                  onTransaction={onTransaction}
                  decision={decisions[current.transferId]}
                  saved={inspections[current.transferId]}
                  exam={
                    status(current) === 'ACCEPTED'
                      ? (exams[current.transferId] ?? {
                          status: 'Pending examination',
                        })
                      : undefined
                  }
                  draft={drafts[current.transferId] ?? inspections[current.transferId] ?? blankInspection}
                  onDraft={v => setDrafts(prev => ({ ...prev, [current.transferId]: v }))}
                  save={v=>{void run(()=>mutate(current.transferId,'inspection',v))}}
                  back={back}
                  backLabel={originPage.current === 'queue' ? 'Examiner assignments' : originPage.current === 'reports' ? 'Issued reports' : 'Transfers'}
                  decide={decide}
                  queue={() => originPage.current === 'queue' ? back() : navigate('queue', current.transferId)}
                />
              ) : (
                <div className="inbox-layout">
                  <section className="inbox-content">
                    <h1 id="inbox-heading" tabIndex={-1}>Incoming transfers</h1>
                    <p className="muted">Transfers from Police B awaiting review and acceptance.</p>
                    <div className="chips summary-chips">
                      <span className="badge quiet">{pending} awaiting acceptance</span>
                      <span className="badge warning">{attention} need attention</span>
                      <span className="badge ok">{pending - attention} checks passed</span>
                    </div>
                    <div className="inbox-toolbar">
                      <div className="tabs" aria-label="Filter by transfer status">
                        {tabs.map(t => <button aria-pressed={t === tab} key={t} onClick={() => setTab(t)}>{t === 'all' ? 'All' : statusLabel[t]} <b>{count(t)}</b></button>)}
                      </div>
                      <label className="sort">Sort by <select value={sort} onChange={e => setSort(e.target.value)}><option value="attention">Needs attention first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
                    </div>
                    <div className="chips filters" aria-label="Digital check filters">
                      {([['all','All checks'], ['attention','Needs attention only'], ['passed','Checks passed']] as const).map(([v,l]) => <button key={v} className="filter-chip" aria-pressed={checkFilter === v} onClick={() => setCheckFilter(v)}>{l}</button>)}
                      <label className="sort">Case <select value={caseFilter} onChange={e => setCaseFilter(e.target.value)}><option value="all">All cases</option>{cases.map(c => <option key={c}>{c}</option>)}</select></label>
                    </div>
                    <div className="transfer-list">
                      {rows.map(i => <article key={i.transferId} className={'transfer-row ' + (issues(i) ? 'attention ' : '') + (preview?.transferId === i.transferId ? 'selected' : '')}>
                        <button id={'row-' + i.transferId} className="row-select" aria-pressed={preview?.transferId === i.transferId} onClick={() => setPreviewId(i.transferId)}>
                          <span className="item-group"><strong className="item">{i.description}</strong><strong className="mono">{i.transferId}</strong><span className="secondary-ids mono">{i.caseId} · {i.evidenceId}</span></span>
                          <span className="check-group"><span className={'badge ' + (issues(i) ? 'warning' : 'ok')}>{issues(i) ? `▲ ${issues(i)} need attention` : `✓ ${i.checks.length} checks passed`}</span><span className={'badge ' + (progress(i) === 'Inspection saved' ? 'progress-saved' : progress(i) === 'Inspection in progress' ? 'progress-draft' : 'quiet')}>{progress(i)}</span>{tab === 'all' && <span className={'badge ' + status(i).toLowerCase()}>{statusLabel[status(i)]}</span>}</span>
                          <span className="received"><small>Received (UTC)</small><strong>{new Date(received[i.transferId]).toISOString().slice(11,16)} UTC</strong></span>
                        </button>
                        <button className="outline" onClick={() => open(i)}>{status(i) === 'AWAITING_ACCEPTANCE' ? 'Review →' : 'View →'}</button>
                      </article>)}
                      {!rows.length && <div className="empty"><strong>{count(tab) ? 'No transfers match your filters.' : tab === 'all' ? 'No transfers available.' : tab === 'AWAITING_ACCEPTANCE' ? 'No incoming transfers awaiting acceptance.' : `No ${statusLabel[tab].toLowerCase()} transfers yet.`}</strong><p className="muted">Local demo: no live Police B delivery is connected.</p>{(query || checkFilter !== 'all' || caseFilter !== 'all') && <button onClick={() => { setQuery(''); setCheckFilter('all'); setCaseFilter('all') }}>Clear filters</button>}</div>}
                    </div>
                  </section>
                  <aside className="preview-column" aria-label="Selected transfer preview">
                    {preview ? <section className="card preview">
                      <p className="muted small">Selected transfer</p><h2>{preview.description}</h2><span className="mono muted">{preview.transferId}</span>
                      <dl><dt>Case</dt><dd className="mono">{preview.caseId}</dd><dt>Evidence</dt><dd className="mono">{preview.evidenceId}</dd><dt>Expected seal</dt><dd className="mono">{preview.expectedSeal}</dd><dt>Status</dt><dd><span className={'badge '+status(preview).toLowerCase()}>{statusLabel[status(preview)]}</span></dd><dt>Digital checks</dt><dd><span className={'badge '+(issues(preview) ? 'warning' : 'ok')}>{issues(preview) ? `${issues(preview)} need attention` : 'All passed'}</span></dd><dt>Inspection</dt><dd>{progress(preview)}</dd><dt>Attachments</dt><dd>{attachments[preview.transferId]?.length ? `${attachments[preview.transferId].length} stored on server` : 'None received'}</dd><dt>Custody</dt><dd>{preview.custodyHistory.length} recorded</dd></dl>
                      {status(preview) === 'AWAITING_ACCEPTANCE' && <p className={'preview-note '+(issues(preview) ? 'warning' : '')}>{issues(preview) ? 'Acceptance is blocked until digital checks pass. You can still reject manually.' : 'Open the review to verify details and record the physical inspection.'}</p>}
                      <button className="primary full" onClick={() => open(preview)}>{status(preview) === 'AWAITING_ACCEPTANCE' ? 'Open review' : 'View decision'} →</button>
                    </section> : <section className="card preview"><h2>No transfer selected</h2><p className="muted">Transfers matching your filters will appear here.</p></section>}
                    <section className="practice-note card"><h3>ⓘ Local backend demo</h3><p>Police B and Cardano are simulated. GAD records persist on the backend.</p><button className="text-button" onClick={() => setShowSimulation(true)}>What is simulated?</button></section>
                  </aside>
                </div>
              )}
            </>}</>
          </div>
          {page === 'queue' && (
            <>
              <div className="btns">
                <button type="button" className="outline" onClick={backFromQueue}>← Back to {queueReturnId ? 'transfer review' : 'Transfers'}</button>
              </div>
              <h1 id="queue-heading" tabIndex={-1}>Examiner assignments</h1>
              <ul className="queue">
                {accepted.filter(matches).map((i) => (
                  <AssignmentDesk key={i.transferId} row={workflow[i.transferId]} busy={busy} onAssign={examiner=>run(()=>mutate(i.transferId,'assignment',{examiner}))} onOpen={()=>open(i)}/>
                ))}
              </ul>
              {!accepted.filter(matches).length && (
                <p className="empty">
                  {accepted.length
                    ? 'No items match your search.'
                    : 'Accepted evidence will appear here.'}
                </p>
              )}
            </>
          )}
          {page === 'reports' && <section className="gad-reports"><div className="btns"><button className="outline" onClick={()=>navigate(reportsReturn)}>← Back to {reportsReturn==='queue'?'examiner assignments':'Transfers'}</button></div><h1 id="reports-heading" tabIndex={-1}>Issued reports</h1><p className="muted">Fictional reports for accepted and examined evidence.</p>{issued.filter(matches).map(i=>{const exam=exams[i.transferId];return exam?.status==='Report Issued' ? <article className="card" key={i.transferId}><h2>{exam.report.reportId} · {i.description}</h2><p>{i.caseId} · {i.evidenceId}</p><IssuedReport report={exam.report} issuedAt={exam.issuedAt} transferId={i.transferId} transactions={transactions} onTransaction={onTransaction}/><button onClick={()=>open(i)}>Open original transfer</button></article>:null})}{!issued.filter(matches).length&&<p className="empty">{issued.length?'No reports match your search.':'No reports issued yet. Reports will appear after supervisor issuance.'}</p>}</section>}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobile workspace">
        {destinations()}
      </nav>
      {showSimulation && <Dialog title="What is simulated?" className="simulation-drawer" close={() => setShowSimulation(false)}>
        <div className="line"><h2>What is simulated?</h2><button aria-label="Close simulation drawer" onClick={() => setShowSimulation(false)}>×</button></div>
        <p>Local backend demo uses real server operations with fictional evidence and simulated external systems.</p>
        <ul><li>Police B deliveries and custody history are fictional fixtures.</li><li>Cardano transaction statuses are explicitly simulated, not live confirmations.</li><li>GAD decisions, inspections, examinations and reports persist in a local database.</li><li>Server performs real demo-key signing, SHA-256, encryption and access checks.</li><li>Demo identities and passwords are not production credentials.</li></ul>
        <button type="button" onClick={() => setShowSimulation(false)}>← Back to workspace</button>
      </Dialog>}
      {signOut && <Dialog title="Sign out of practice" close={()=>setSignOut(false)}><h2>Sign out?</h2><p>Signing out ends this session. Saved records remain in the backend database.</p><div className="btns"><button className="primary" onClick={()=>onSignOut('Signed out. Server records remain saved.')}>Confirm sign out</button><button onClick={()=>setSignOut(false)}>← Back to workspace</button></div></Dialog>}
      {drawer && (
        <Dialog title="Workspace menu" close={() => setDrawer(false)}>
          <h2>Workspace menu</h2>
          <nav>{destinations()}</nav>
          <p>Officer: {officerRef}</p><button onClick={()=>{setDrawer(false);setSignOut(true)}}>Sign out</button>
          <button
            onClick={() => {
              setDrawer(false)
              setShowSimulation(true)
            }}
          >
            What is simulated?
          </button>
          <button type="button" onClick={() => setDrawer(false)}>← Back to workspace</button>
        </Dialog>
      )}
    </>
  )
}
function Root(){
 const [user,setUser]=useState<User|null>(null),[message,setMessage]=useState(''),[ready,setReady]=useState(false),[wallet,setWallet]=useState(false)
 useEffect(()=>{api<User>('/auth/me').then(setUser).catch(()=>{}).finally(()=>setReady(true))},[])
 const endSession=useRef((reason:string)=>{void api('/auth/logout',{}).catch(()=>{}).finally(()=>{setMessage(reason);setWallet(false);setUser(null)})}).current
 useEffect(()=>{if(!ready)return;const target=user?'/'+user.role:'/login';if(location.pathname!==target)history.replaceState(null,'',target);if(!user)return;const t=window.setTimeout(()=>endSession('Session expired. Sign in again.'),Math.max(0,user.exp-Date.now()));return ()=>clearTimeout(t)},[user,ready,endSession])
 if(!ready)return <p>Connecting to GAD backend…</p>
 const signOut=()=>endSession('Signed out.')
 if(!user)return <PracticeSignIn onSignIn={setUser} message={message}/>
 if(user.role==='admin')return <AdminDashboard user={user} onSignOut={signOut}/>
 if(user.role==='treasurer')return <WalletDashboard user={user} onSignOut={signOut}/>
 if(user.role==='recipient')return <RecipientWorkspace user={user} onSignOut={signOut}/>
 if(wallet)return <WalletDashboard user={user} onSignOut={signOut} onBack={()=>setWallet(false)}/>
 const onWallet=()=>setWallet(true)
 return user.role==='officer'?<App officerRef={user.user} onSignOut={endSession} onWallet={onWallet}/>:user.role==='examiner'?<ExaminerDashboard key={user.user} user={user} onSignOut={signOut} onWallet={onWallet}/>:<SupervisorDashboard key={user.user} user={user} onSignOut={signOut} onWallet={onWallet}/>

}
const stagingPath =
    location.pathname.replace(/\/$/, '') === '/cardano-staging'

createRoot(document.getElementById('root')!).render(
    stagingPath ? <CardanoSession /> : <><div className="practice-environment-banner" role="note">PRACTICE ONLY · Fictional evidence and simulated blockchain confirmations · Do not use real evidence or wallet credentials.</div><Root /></>
)
