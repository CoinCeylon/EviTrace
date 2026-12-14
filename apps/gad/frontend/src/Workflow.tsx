import type {User} from './gadBackend'
import {Icon} from './RoleUi'

const pages = {
 home:['Dashboard','inbox','Choose a task to open its authorized records.'],
 inbox:['Evidence inbox','inbox','Inspect incoming evidence and prepare custody requests.'],
 accepted:['Accepted evidence','check','View accepted receipts and their assignment status.'],
 assign:['Examiner assignments','users','Prepare an assignment after custody confirmation.'],
 custody:['Custody history','history','Review GAD receipt and operation status. Full cross-institution history is available only through Oversight.'],
 exams:['My examinations','file','Start or complete an assigned examination. Save findings before completion.'],
 findings:['Examination findings','search','Record findings during an examination or review previously saved notes.'],
 create:['Create forensic report','plus','Prepare a PDF for a completed examination and submit it for supervisor review.'],
 submitted:['Submitted reports','file','Check submitted versions and prepare recording drafts for approved reports.'],
 corrections:['Report corrections','history','Review supervisor feedback and submit a revised version.'],
 assignments:['Assignment overview','users','Review assignment requests and their Cardano status.'],
 monitor:['Examination monitoring','search','Follow examination progress and completion dates.'],
 approvals:['Report approvals','check','Review the exact PDF version before approving or returning it.'],
 issuance:['Report issuance','file','Track approved reports through recording and release. Use Transaction review for authorized delivery after confirmation.'],
 issued:['Issued reports','history','Only released reports belong here. An approved PDF or recorded commitment alone does not establish release.'],
 pending:['Pending authorizations','clock','Find transactions waiting for your treasury signature.'],
 history:['Transaction history','history','Inspect previous authorized operations and their outcomes.'],
 treasury:['Treasury wallet','wallet','Review the registered wallet and authorization expiry. No live balance feed is configured.'],
 accounts:['Institutional accounts','users','Review provisioned accounts and access status.'],
 bindings:['Wallet bindings','wallet','Review available supervisor key bindings. Other account key hashes are private.'],
 registry:['Supervisor Registry','file','Inspect the finalized supervisor and registry version.'],
 transactions:['Transaction review','history','Review an authorized Cardano operation by ID.'],
 identity:['Identity & system status','lock','Check your wallet session and available operations.'],
 reports:['Report access','file','Only explicitly released reports are accessible.']
} as const
export type Page=keyof typeof pages
const byRole:Record<User['role'],Page[]>={
 officer:['inbox','accepted','assign','custody'],
 examiner:['exams','findings','create','submitted','corrections'],
 supervisor:['assignments','monitor','approvals','issuance','issued'],
 treasurer:['pending','history','treasury'],
 admin:['accounts','bindings','registry'],
 recipient:['reports']
}
export function navigation(role:User['role']):Page[]{return ['home',...byRole[role],'transactions','identity']}
export function describe(page:Page){return pages[page]}
export function Overview({role,open}:{role:User['role'],open:(p:Page)=>void}){
 return <section aria-label="Role tasks" className="flow-cards">{byRole[role].map(id=>{
  const [title,icon,description]=pages[id]
  return <button key={id} onClick={()=>open(id)}><Icon name={icon}/><strong>{title}</strong><Icon name="arrow"/><span>{description}</span></button>
 })}</section>
}
