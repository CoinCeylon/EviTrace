import {useRef,useState} from 'react'
type Api=<T>(path:string,body?:unknown)=>Promise<T>
type Options={transferId:string;role:string;expectedSeal:string|null;inspectionVersion:number|null;canAccept:boolean;canAssign:boolean;examiners:{userId:string}[];canRecordReport:boolean;reportVersion:number|null;linked:{accept:string|null;assign:string|null;report:string|null};preparationEnabled:boolean}
export function CardanoDraftPanel({api,transferId,role,disabled,onChanged}:{api:Api;transferId:string;role:string;disabled:boolean;onChanged:()=>Promise<void>}){
    const [data,setData]=useState<Options|null>(null),[target,setTarget]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
    const lock=useRef(false),endpoint='/cardano/drafts/'+encodeURIComponent(transferId)
    async function load(){const result=await api<Options>(endpoint);if(result.transferId!==transferId||result.role!==role)throw new Error('Draft identity mismatch');setData(result)}
    async function run(fn:()=>Promise<void>){if(lock.current||disabled)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn()}catch(e){setData(null);setError(e instanceof Error?e.message:'Draft request failed')}finally{lock.current=false;setBusy(false)}}
    function create(action:'accept'|'assign'|'report',input:unknown){if(!window.confirm('Record this local operation draft? This does not sign or submit a blockchain transaction.'))return;void run(async()=>{const result=await api<{operationId:string;status:string}>(endpoint+'/'+action,input);setMessage('Operation '+result.operationId+' · '+result.status);await load();await onChanged()})}
    const locked=busy||disabled
    return <section className="gad-extra"><h4>Cardano operation requests</h4><button disabled={locked} onClick={()=>void run(load)}>{busy?'Working…':'Refresh request eligibility'}</button>{error&&<p className="err" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{data&&<>
        {role==='officer'&&<><p>Verified expected seal: {data.expectedSeal??'Not available'}</p>{data.canAccept&&<button disabled={locked} onClick={()=>create('accept',{inspectionVersion:data.inspectionVersion})}>Create acceptance draft</button>}{data.canAssign&&<><label>Assigned Examiner<select value={target} onChange={e=>setTarget(e.target.value)} disabled={locked}><option value="">Select active Examiner</option>{data.examiners.map(x=><option key={x.userId} value={x.userId}>{x.userId}</option>)}</select></label><button disabled={locked||!target} onClick={()=>create('assign',{examinerUserId:target})}>Create assignment draft</button></>}</>}
        {role==='examiner'&&data.canRecordReport&&<button disabled={locked} onClick={()=>create('report',{reportVersion:data.reportVersion})}>Create approved report recording draft</button>}
        {Object.entries(data.linked).map(([action,op])=>op&&<p key={action}>{action}: <span className="mono gad-hash">{op}</span></p>)}
        <p className="muted">Drafts are local only. Funded preparation and signing are disabled pending the shared deployment and commitment protocol.</p>
    </>}</section>
}
