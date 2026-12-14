import type { Attachment, Receipt, Report, Transaction } from './gadServices'
import type { Transfer, Decision } from './model'
import type { Inspection } from './InspectionForm'
import type { Examination } from './ExaminationQueueItem'
export type User={user:string;role:'officer'|'examiner'|'supervisor'|'recipient'|'admin'|'treasurer';exp:number}
type Doc=Omit<Attachment,'file'>&{type:string;size:number}
type ServerReport=Omit<Report,'file'>&{document:Doc}
export type Assignment={examiner:string;status:'Pending approval'|'Approved'|'Rejected';assignedBy:string;assignedAt:string;revision:number;reviewedBy?:string;reviewedAt?:string;reason?:string|null}
export type ReportReview={status:'Draft'|'Pending approval'|'Corrections required'|'Approved'|'Awaiting blockchain'|'Issued';version:number;sha256:string;submittedBy?:string;submittedAt?:string;reviewedBy?:string;reviewedAt?:string;reason?:string|null;previousFeedback?:string|null;issuedBy?:string;issuedAt?:string}
export type Row={item:Transfer & {receivedAt:string};inspection:Inspection|null;decision:Decision|null;receipt:Receipt|null;exam:(Examination & {findings?:string;examiner?:string})|null;assignment:Assignment|null;reportReview:ReportReview|null;legacyWorkflow:string|null;report:(ServerReport & {findings?:string})|null;documents:Doc[];transactions:Record<string,Transaction>}
export async function api<T>(path:string,body?:unknown):Promise<T>{const response=await fetch('/api/v1'+path,{credentials:'same-origin',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});const data=await response.json().catch(()=>{throw new Error('Backend unavailable or wrong URL. Start the GAD server.')});if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);return data as T}
export const mutate=(id:string,action:string,body:unknown)=>api<Row>('/transfers/'+encodeURIComponent(id)+'/'+action,body)
export async function getFile(id:string,fileId:string):Promise<Blob>{const r=await fetch('/api/v1/transfers/'+encodeURIComponent(id)+'/files/'+encodeURIComponent(fileId),{credentials:'same-origin'});if(!r.ok)throw new Error('File access denied or unavailable ('+r.status+')');return r.blob()}
export async function encodeFile(file:Blob){const b=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
export async function reportFile(row:Row):Promise<Report>{if(!row.report)throw new Error('Report missing');const {document,...meta}=row.report;return {...meta,file:await getFile(row.item.transferId,document.id)}}
