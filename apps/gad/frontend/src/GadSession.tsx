import {useEffect,useState,type FormEvent} from 'react'
import {api,getFile,type User} from './gadBackend'
import {FileActions,CheckCopy} from './GadPanels'
const demoAccounts = [
 {id:'GAD-OFFICER-01',label:'GAD Officer'},
 {id:'GAD-EXAMINER-01',label:'Examiner'},
 {id:'GAD-SUPERVISOR-01',label:'Supervisor'},
 {id:'GAD-ADMIN-01',label:'IT Administrator'},
 {id:'GAD-TREASURER-01',label:'Treasurer'},
] as const

export function PracticeSignIn({onSignIn,message}:{onSignIn:(u:User)=>void;message:string}){
 const [account,setAccount]=useState(''),[otherUser,setOtherUser]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const user=account==='other'?otherUser.trim():account
 async function submit(e:FormEvent){
  e.preventDefault()
  if(busy||!user||!password)return
  setBusy(true);setError('')
  try{onSignIn(await api<User>('/auth/login',{user,password}))}catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <main className="gad-login"><section className="card">
  <h1>EviTrace · GAD</h1><h2>Local demo sign-in</h2>
  <p className="practice-note">Server validates demo credentials. Use fictional evidence only. Default demo password: <code>GadDemo-2026!</code></p>
  {message&&<p role="status">{message}</p>}{error&&<p className="err" role="alert">{error}</p>}
  <form onSubmit={submit}>
   <label htmlFor="gad-login-account">Select account
    <select id="gad-login-account" required disabled={busy} value={account} onChange={e=>{setAccount(e.target.value);setOtherUser('');setPassword('');setError('')}} style={{font:'inherit',minHeight:44,padding:'10px 12px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',color:'#14213d',boxSizing:'border-box'}}>
     <option value="" disabled>Select your role</option>
     {demoAccounts.map(a=><option key={a.id} value={a.id}>{a.label} — {a.id}</option>)}
     <option value="other">Other account / report recipient</option>
    </select>
   </label>
   {account==='other'&&<label htmlFor="gad-login-user">User ID<input id="gad-login-user" required disabled={busy} value={otherUser} onChange={e=>setOtherUser(e.target.value)} autoComplete="username" placeholder="Enter your account ID"/></label>}
   <label htmlFor="gad-login-password">Password<input id="gad-login-password" type="password" required disabled={busy} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>
   <button type="submit" className="primary" disabled={busy||!user||!password}>{busy?'Signing in…':'Sign in'}</button>
  </form>
 </section></main>
}
type R={transferId:string;reportId:string;sha256:string;issuedAt:string}
export function RecipientWorkspace({user,onSignOut}:{user:User;onSignOut:()=>void}){const [rows,setRows]=useState<R[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[selected,setSelected]=useState<{row:R;file:Blob}|null>(null);useEffect(()=>{api<R[]>('/reports').then(setRows).catch(e=>setError(String(e))).finally(()=>setLoading(false))},[]);return <main className="gad-login"><section className="card"><h1>Authorized report access</h1><p>{user.user} · server-enforced permissions</p><button onClick={onSignOut}>Sign out</button>{error&&<p role="alert" className="err">{error}</p>}{loading?<p>Loading reports…</p>:!rows.length?<p>No issued reports available to this identity.</p>:rows.map(r=><div key={r.reportId} className="gad-extra"><strong>{r.reportId}</strong><p>{r.issuedAt}</p><button onClick={async()=>{setError('');try{setSelected({row:r,file:await getFile(r.transferId,r.reportId)})}catch(e){setError(String(e))}}}>Open issued report</button></div>)}{selected&&<div className="gad-extra"><FileActions file={selected.file} name={selected.row.reportId+'.pdf'}/><CheckCopy sha256={selected.row.sha256}/><button onClick={()=>setSelected(null)}>← Back to reports</button></div>}</section></main>}
