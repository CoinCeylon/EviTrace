import {describe,type Page} from './Workflow'
import {Icon} from './RoleUi'
import { CardanoDraftPanel } from './CardanoDraftPanel'
import { CardanoConfidentialPanel } from './CardanoConfidentialPanel'
import { useRef, useState } from 'react'
import type { User } from './gadBackend'

type Api = <T>(path:string, body?:unknown)=>Promise<T>
type Transfer = {transferId:string;assetUnit:string;status:string;operationId:string|null;operationStatus:string|null;assignmentEligible:boolean;examinationStatus:string|null}
type Exam = {transferId:string;status:string;assignmentOperationId:string|null;assignmentStatus:string|null;reportOperationId:string|null;reportStatus:string|null;startedAt:string|null;completedAt:string|null;canStart:boolean;canComplete:boolean;reportRelease:string}
type Account = {userId:string;role:string;active:boolean;supervisorKeyHash:string|null}
type Workspace = {role:string;transfers:Transfer[];examinations:Exam[];accounts:Account[];registry:{status:string;version?:string;operationId?:string;supervisor?:string}|null;limit:number}
const readable=(status:string|null|undefined)=>status?.replaceAll('_',' ').toLowerCase() || 'Not available'

export function CardanoRoleWorkspace({page,api,user,disabled,registryActions}:{page:Page;api:Api;user:User;disabled:boolean;registryActions:boolean}) {
    const reportPage=['create','submitted','corrections','approvals','issuance'].includes(page)
    const [reviews,setReviews]=useState<Record<string,string>>({})
    const [notice,setNotice]=useState('')
    async function afterSave(){
        setNotice('Record updated. Check the relevant queue for its current status.')
        await reload()
    }
    const [search,setSearch]=useState('')
    const [filter,setFilter]=useState('')
    const [data,setData]=useState<Workspace|null>(null)
    const [busy,setBusy]=useState(false)
    const [error,setError]=useState('')
    const [message,setMessage]=useState('')
    const [target,setTarget]=useState('')
    const [registryType,setRegistryType]=useState('INITIALIZE_REGISTRY')
    const [registryId,setRegistryId]=useState('')
    const lock=useRef(false)
    async function reload(){
        const result=await api<Workspace>('/cardano/workspace')
        if(result.role!==user.role || !Array.isArray(result.transfers) || !Array.isArray(result.examinations) || !Array.isArray(result.accounts)) throw new Error('Invalid role workspace response')
        const statuses:Record<string,string>={}
        if(reportPage){
            // Reuse the role-authorized read. Retain only the status, never PDF bytes or notes.
            for(const exam of result.examinations){
                if(exam.assignmentStatus!=='APPLIED'||!['EXAMINATION_COMPLETED','REPORT_PENDING','REPORT_RECORDED'].includes(exam.status))continue
                const id=exam.transferId
                const state=await api<{role:string;transferId:string;report:null|{status:string}}>('/cardano/confidential/'+encodeURIComponent(id))
                if(state.role!==user.role||state.transferId!==id)throw Error('Report identity mismatch')
                statuses[id]=state.report?.status??'NOT_SUBMITTED'
            }
        }
        setReviews(statuses)
        setData(result)
    }
    async function run(action:()=>Promise<void>){
        if(lock.current || disabled) return
        lock.current=true;setBusy(true);setError('');setMessage('')
        try {await action()} catch(e){setData(null);setError(e instanceof Error?e.message:'Workspace request failed')}
        finally{lock.current=false;setBusy(false)}
    }
    function examination(item:Exam,action:'start'|'complete'){
        if(!window.confirm((action==='start'?'Start':'Mark complete')+' examination '+item.transferId+'? This updates the application record, not a blockchain proof.')) return
        void run(async()=>{await api('/cardano/examinations/'+encodeURIComponent(item.transferId)+'/'+action,{});setMessage('Examination status updated.');await reload()})
    }
    function createRegistry(){
        if(!registryActions || user.role!=='admin' || !data?.accounts.some(a=>a.active && a.supervisorKeyHash===target))return
        const operationId=registryId.trim() || ('REG-'+crypto.randomUUID())
        setRegistryId(operationId)
        void run(async()=>{await api('/cardano/registry/requests',{operationId,operationType:registryType,targetKeyHash:target});setMessage('Registry request recorded. Prepare the same request before reviewing it.');await reload()})
    }
    function prepareRegistry(){
        if(!registryActions || user.role!=='admin' || !/^[A-Za-z0-9_-]{1,128}$/.test(registryId.trim()))return
        void run(async()=>{await api('/cardano/registry/requests/'+encodeURIComponent(registryId.trim())+'/prepare',{});setMessage('Preparation response received. Review the operation in the transaction panel.');await reload()})
    }
    const locked=busy||disabled
    const receipts=(data?.transfers||[]).filter(t=>{
        if(page==='accepted')return t.status==='ACCEPTED'
        if(page==='assign')return t.assignmentEligible||!!t.examinationStatus
        if(page==='inbox')return ['AWAITING_ACCEPTANCE','ACCEPTANCE_PENDING'].includes(t.status)
        return true
    })
    const exams=(data?.examinations||[]).filter(e=>{
        const state=reviews[e.transferId]
        switch(page){
            case 'findings':return !!e.startedAt||e.status==='EXAMINATION_IN_PROGRESS'
            case 'create':return state==='NOT_SUBMITTED'&&e.status==='EXAMINATION_COMPLETED'
            case 'submitted':return !!state&&state!=='NOT_SUBMITTED'
            case 'corrections':return state==='RETURNED_FOR_CORRECTION'
            case 'approvals':return state==='AWAITING_REVIEW'
            case 'issuance':return state==='APPROVED_LOCAL'
            default:return true
        }
    })
    const matches = receipts.filter(t=>(!filter||t.status===filter)&&[t.transferId,t.assetUnit,t.operationId].some(v=>String(v??'').toLowerCase().includes(search.trim().toLowerCase())))
    return <section className="gad-extra">
        <div className="desk-row"><div><h3>{reportPage?'Report queue':'Institutional work queue'}</h3>
            <p className="muted">{data?'Showing records available to your role.':'Load your workspace to check for assigned records.'}</p></div>
            <button className="primary" disabled={locked} onClick={()=>void run(reload)}><Icon name="refresh"/>{busy?'Loading…':data?'Refresh workspace':'Load workspace'}</button>
        </div>
        {notice&&<p role="status">{notice}</p>}
        {error&&<p className="err" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
        {data&&<>
            {user.role==='officer'&&<>
                <h4>{describe(page)[0]} · {matches.length}</h4>
                {receipts.length>0&&<div className="desk-filter">
                    <input type="search" aria-label="Search incoming evidence" placeholder="Search transfer, asset or operation ID" value={search} onChange={e=>setSearch(e.target.value)}/>
                    <select aria-label="Transfer status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All statuses</option>{[...new Set(receipts.map(t=>t.status))].map(x=><option key={x} value={x}>{readable(x)}</option>)}</select>
                </div>}
                {matches.length===0?<div className="desk-empty"><Icon name="inbox"/>{receipts.length?<><strong>No matching transfers</strong><button onClick={()=>{setFilter('');setSearch('')}}>Clear filters</button></>:<><strong>No matching receipts yet</strong><p>{page==='inbox'?'Police B transfers appear after signed handoff verification.':'A verified transfer must reach the relevant custody stage first.'}</p></>}</div>:matches.map(item=><article className="gad-extra" key={item.transferId}>
                    <strong>{item.transferId}</strong><p>{readable(item.status)}</p>
                    <details><summary>Evidence asset identity</summary><p className="mono gad-hash">{item.assetUnit}</p></details>
                    <p>Custody operation: {item.operationId||'Not requested'} · {readable(item.operationStatus)}</p>
                    <p>Examiner assignment: {item.assignmentEligible?'Eligible after confirmed receipt':readable(item.examinationStatus)}</p>
                    {page==='inbox'&&<CardanoConfidentialPanel author={user.user} api={api} transferId={item.transferId} role={user.role} disabled={locked} onChanged={afterSave}/>}
                    {['inbox','assign'].includes(page)&&<CardanoDraftPanel api={api} transferId={item.transferId} role={user.role} disabled={locked} onChanged={afterSave}/>}
                </article>)}
                <p className="muted">Local drafts require encrypted storage and verified workflow records. See Transaction review for available actions.</p>
            </>}
            {(user.role==='examiner'||user.role==='supervisor')&&<>
                <h4>{describe(page)[0]} · {exams.length}</h4>
                {data.registry&&<p>Registry: {readable(data.registry.status)}</p>}
                {exams.length===0?<div className="desk-empty"><Icon name="file"/><strong>{reportPage?'No matching reports':'No matching examinations'}</strong><p>{reportPage?'This queue updates after examination completion, submission or review.':'Refresh after a new assignment or approval.'}</p></div>:exams.map(item=><article className="gad-extra" key={item.transferId}>
                    <strong>{item.transferId}</strong><p>{readable(item.status)}</p>
                    <p>Assignment: {item.assignmentOperationId||'None'} · {readable(item.assignmentStatus)}</p>
                    {reportPage&&<p className="desk-status">Review · {readable(reviews[item.transferId])}</p>}
                    <p>Recording operation: {item.reportOperationId||'Not requested'} · {readable(item.reportStatus)}</p>
                    {item.startedAt&&<p>Started: {new Date(item.startedAt).toLocaleString()}</p>}
                    {item.completedAt&&<p>Completed: {new Date(item.completedAt).toLocaleString()}</p>}
                    {page==='exams'&&item.canStart&&<button disabled={locked} onClick={()=>examination(item,'start')}>Start examination</button>}
                    {page==='exams'&&item.canComplete&&<button disabled={locked} onClick={()=>examination(item,'complete')}>Mark examination complete</button>}
                    <p>Report release requires the approved Cardano-only policy and verified on-chain report commitment.</p>
                    {(reportPage||page==='findings'||page==='exams')&&item.assignmentStatus==='APPLIED'&&<><CardanoConfidentialPanel author={user.user} api={api} transferId={item.transferId} role={user.role} disabled={locked} onChanged={afterSave}/>{page==='submitted'&&user.role==='examiner'&&<CardanoDraftPanel api={api} transferId={item.transferId} role={user.role} disabled={locked} onChanged={afterSave}/>}</>}
                </article>)}
                <p className="muted">Private report upload and review require configured encrypted storage. Midnight is deferred.</p>
            </>}
            {user.role==='admin'&&<>
                {page==='bindings'&&<><h4>Supervisor wallet bindings</h4>{data.accounts.some(a=>a.supervisorKeyHash)?data.accounts.filter(a=>a.supervisorKeyHash).map(a=><article key={a.userId}><strong>{a.userId}</strong><p className="mono gad-hash">{a.supervisorKeyHash}</p></article>):<p>No supervisor keys available.</p>}</>}
                {page==='accounts'&&<><h4>Institutional accounts</h4>
                {data.accounts.length===0?<p>No provisioned accounts.</p>:<ul>{data.accounts.map(a=><li key={a.userId}>{a.userId} · {a.role} · {a.active?'Active':'Inactive'}</li>)}</ul>}
                <p className="muted">Accounts are provisioned locally using the approved-binding utility. No password hashes or credentials are exposed.</p>
                </>}
                {page==='registry'&&<><h4>Supervisor Registry</h4>
                {data.registry?.operationId&&<p>Operation · {data.registry.operationId}</p>}
                {data.registry?.supervisor&&<p className="mono gad-hash">Supervisor · {data.registry.supervisor}</p>}<p>{readable(data.registry?.status)}</p>
                {data.registry?.version!==undefined&&<p>Version: {data.registry.version}</p>}
                {registryActions?<>
                    <label>Action<select value={registryType} disabled={locked} onChange={e=>setRegistryType(e.target.value)}><option value="INITIALIZE_REGISTRY">Initialize Registry</option><option value="REPLACE_SUPERVISOR">Replace Supervisor</option></select></label>
                    <label>Supervisor<select value={target} disabled={locked} onChange={e=>setTarget(e.target.value)}><option value="">Select approved supervisor</option>{data.accounts.filter(a=>a.active&&a.supervisorKeyHash).map(a=><option key={a.userId} value={a.supervisorKeyHash!}>{a.userId}</option>)}</select></label>
                    <label>Registry operation ID<input value={registryId} maxLength={128} onChange={e=>setRegistryId(e.target.value)} disabled={locked}/></label>
                    <button disabled={locked||!target} onClick={createRegistry}>Create request</button>
                    <button disabled={locked||!registryId} onClick={prepareRegistry}>Prepare existing request</button>
                </>:<p>Registry creation and preparation are disabled until a trusted provider is configured.</p>}</>}
            </>}
            {user.role==='treasurer'&&<><h4>Treasury authorization</h4><p>Use the transaction review panel for authorized operations. No Treasury balance is inferred from local data. Live funding and submission remain disabled.</p></>}
            <p className="muted">At most {data.limit} records per section. Refresh for current persisted status.</p>
        </>}
    </section>
}
