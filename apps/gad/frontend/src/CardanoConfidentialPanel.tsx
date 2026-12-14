import { reportPdf } from './reportPdf'
import { useRef, useState } from 'react'
type Api=<T>(path:string,body?:unknown)=>Promise<T>
type PrivateRecord={version:number;createdAt:string;notes?:string;sealNumber?:string;condition?:string;reason?:string}
type Report={version:number;commitment:string;createdAt:string;status:string;reviewVersion:number;review:{decision:string;comment:string;at:string}|null}
type PrivateState={transferId:string;role:string;receiptStatus?:string;examinationStatus?:string;inspection?:PrivateRecord|null;rejection?:PrivateRecord|null;findings?:PrivateRecord|null;report:Report|null;release:string}
const maxPdf=1024*1024
function toBase64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
export function CardanoConfidentialPanel({api,transferId,role,disabled,onChanged,author}:{author:string;api:Api;transferId:string;role:string;disabled:boolean;onChanged:()=>Promise<void>}){
    const [data,setData]=useState<PrivateState|null>(null)
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
    const [seal,setSeal]=useState(''),[condition,setCondition]=useState('INTACT'),[notes,setNotes]=useState(''),[reason,setReason]=useState(''),[findings,setFindings]=useState(''),[comment,setComment]=useState('')
    const [body,setBody]=useState('')
    const [pdf,setPdf]=useState<File|null>(null)
    const fileInput=useRef<HTMLInputElement>(null),lock=useRef(false)
    const endpoint='/cardano/confidential/'+encodeURIComponent(transferId)
    const locked=busy||disabled
    function apply(result:PrivateState){
        if(result.transferId!==transferId||result.role!==role)throw new Error('Confidential record identity mismatch')
        setData(result);setSeal(result.inspection?.sealNumber||'');setCondition(result.inspection?.condition||'INTACT');setNotes(result.inspection?.notes||'');setFindings(result.findings?.notes||'')
        setBody('');setReason('');setComment('');setPdf(null);if(fileInput.current)fileInput.current.value=''
    }
    async function run(fn:()=>Promise<void>){
        if(lock.current||disabled)return
        lock.current=true;setBusy(true);setError('');setMessage('')
        try{await fn()}catch(e){setError(e instanceof Error?e.message:'Confidential request failed');setData(null);setPdf(null);setSeal('');setNotes('');setReason('');setFindings('');setComment('')}
        finally{lock.current=false;setBusy(false)}
    }
    async function load(){apply(await api<PrivateState>(endpoint))}
    async function save(action:string,body:unknown){apply(await api<PrivateState>(endpoint+'/'+action,body));setMessage('Confidential application record saved. No blockchain confirmation is implied.');await onChanged()}
    function upload(){
        if(!pdf||!data)return
        const chosen=pdf,expectedVersion=data.report?.version??0
        void run(async()=>{if(chosen.size>maxPdf||chosen.size<16)throw new Error('Select a PDF no larger than 1 MiB');await save('report',{expectedVersion,pdfBase64:toBase64(new Uint8Array(await chosen.arrayBuffer()))})})
    }
    function review(decision:'approve'|'return'){
        if(!data?.report)return
        const r=data.report
        if(!window.confirm((decision==='approve'?'Approve':'Return')+' exact report version '+r.version+'? This is a local review, not a blockchain transaction.'))return
        void run(()=>save('review',{expectedVersion:r.reviewVersion,reportVersion:r.version,reportCommitment:r.commitment,decision,comment}))
    }
    function download(){
        const r=data?.report;if(!r)return
        if(!window.confirm('Download an unissued confidential review copy? The downloaded file is not encrypted by this application. Handle it securely and open only in an approved PDF viewer.'))return
        void run(async()=>{
            const result=await api<{version:number;pdfBase64:string;classification:string}>(endpoint+'/pdf/'+r.version)
            if(result.version!==r.version||result.classification!=='CONFIDENTIAL_INTERNAL_REVIEW_COPY')throw new Error('Unexpected review copy')
            const bytes=Uint8Array.from(atob(result.pdfBase64),c=>c.charCodeAt(0));if(bytes.length>maxPdf)throw new Error('Report too large')
            const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const link=document.createElement('a');link.href=url;link.download='CONFIDENTIAL-UNISSUED-'+transferId+'-v'+r.version+'.pdf';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000)
        })
    }
    return <section className="gad-extra">
        <h4>Confidential application records</h4>
        <button disabled={locked} onClick={()=>void run(load)}>{busy?'Working…':'Load / refresh private records'}</button>
        {error&&<p className="err" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
        {data&&<>
            <p className="muted">Encrypted at rest. Local records are not on-chain verification.</p>
            {role==='officer'&&<>
                <p>Receipt: {data.receiptStatus}</p>
                {data.inspection&&<p>Inspection version {data.inspection.version}: {data.inspection.condition} · Seal {data.inspection.sealNumber}</p>}
                {data.rejection&&<p>Rejection reason: {data.rejection.reason}</p>}
                {data.receiptStatus==='AWAITING_ACCEPTANCE'&&<>
                    <form onSubmit={e=>{e.preventDefault();void run(()=>save('inspection',{expectedVersion:data.inspection?.version??0,sealNumber:seal,condition,notes}))}}>
                        <label>Observed seal<input value={seal} maxLength={200} required disabled={locked} onChange={e=>setSeal(e.target.value)}/></label>
                        <label>Condition<select disabled={locked} value={condition} onChange={e=>setCondition(e.target.value)}>{['INTACT','DAMAGED','MISMATCH','OTHER'].map(x=><option key={x}>{x}</option>)}</select></label>
                        <label>Private inspection notes<textarea value={notes} maxLength={4000} disabled={locked} onChange={e=>setNotes(e.target.value)}/></label>
                        <button disabled={locked||!seal.trim()}>Save inspection</button>
                    </form>
                    <label>Manual rejection reason<textarea value={reason} maxLength={4000} disabled={locked} onChange={e=>setReason(e.target.value)}/></label>
                    <button disabled={locked||!reason.trim()} onClick={()=>{if(window.confirm('Reject this transfer locally? Custody will not transfer and no Treasury action will be created. Police B notification is not connected.'))void run(()=>save('reject',{reason}))}}>Reject evidence</button>
                    <p className="muted">Acceptance remains blocked until trusted ingestion, inspection proof and transaction services are connected.</p>
                </>}
            </>}
            {(role==='examiner'||role==='supervisor')&&<>
                <p>Examination: {data.examinationStatus}</p>
                {role==='examiner'&&data.examinationStatus==='EXAMINATION_IN_PROGRESS'?<form onSubmit={e=>{e.preventDefault();void run(()=>save('findings',{expectedVersion:data.findings?.version??0,notes:findings}))}}>
                    <label>Private examination findings<textarea maxLength={16000} value={findings} onChange={e=>setFindings(e.target.value)} required disabled={locked}/></label>
                    <button disabled={locked||!findings.trim()}>Save findings</button>
                </form>:data.findings&&<p style={{whiteSpace:'pre-wrap'}}>{data.findings.notes}</p>}
                <h4>Forensic report</h4>
                {data.report?<>
                    <p>Version {data.report.version} · {data.report.status}</p>
                    <details><summary>Report commitment</summary><p className="mono gad-hash">{data.report.commitment}</p></details>
                    {data.report.review&&<p>Supervisor comment: {data.report.review.comment||'No comment'}</p>}
                    <button disabled={locked} onClick={download}>Download internal review copy</button>
                </>:<p>No report submitted.</p>}
                {role==='examiner'&&data.examinationStatus==='EXAMINATION_COMPLETED'&&(!data.report||data.report.status==='RETURNED_FOR_CORRECTION')&&<>
                    <label>Report text for internal review<textarea rows={9} maxLength={16000} disabled={locked} value={body} placeholder="Describe the methods, observations and conclusions." onChange={e=>{setBody(e.target.value);setPdf(null);if(fileInput.current)fileInput.current.value=''}}/></label>
                    <p>Use plain English text for the built-in PDF generator. For other scripts or formatted reports, attach a PDF instead.</p>
                    <button disabled={locked||!body.trim()} onClick={()=>{
                        try{
                            const version=(data.report?.version??0)+1
                            const draft=new File([reportPdf(transferId,author,version,body)],'Review-'+transferId+'-v'+version+'.pdf',{type:'application/pdf'})
                            if(fileInput.current)fileInput.current.value=''
                            setPdf(draft);setError('')
                        }catch(e){setPdf(null);setError(String(e))}
                    }}>Generate review PDF</button>
                    <label>Report PDF (maximum 1 MiB)<input ref={fileInput} type="file" accept="application/pdf,.pdf" disabled={locked} onChange={e=>setPdf(e.target.files?.[0]||null)}/></label>
                    {pdf&&<div className="desk-row"><span>Selected · {pdf.name}</span><button onClick={()=>{
                        const url=URL.createObjectURL(pdf)
                        const a=document.createElement('a');a.href=url;a.download=pdf.name;a.click()
                        setTimeout(()=>URL.revokeObjectURL(url),30000)
                    }}>Download unencrypted draft</button></div>}
                    <button disabled={locked||!pdf} onClick={upload}>Submit report version for review</button>
                </>}
                {role==='supervisor'&&data.examinationStatus==='EXAMINATION_COMPLETED'&&data.report?.status==='AWAITING_REVIEW'&&<>
                    <label>Review comment<textarea value={comment} maxLength={4000} disabled={locked} onChange={e=>setComment(e.target.value)}/></label>
                    <button disabled={locked} onClick={()=>review('approve')}>Approve exact report version</button>
                    <button disabled={locked||!comment.trim()} onClick={()=>review('return')}>Return for correction</button>
                </>}
                <p>Final issuance requires exact approved report, verified Cardano signatures and confirmed report commitment. This workspace cannot issue a final report.</p>
            </>}
        </>}
    </section>
}
