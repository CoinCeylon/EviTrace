import {useState, type InputHTMLAttributes} from 'react'
export function Brand(){
 return <div className="desk-brand">
  <svg aria-hidden="true" width="42" height="46" viewBox="0 0 42 46" fill="none" strokeLinecap="round" strokeLinejoin="round">
   <path d="M21 3 38 9v12q0 13-17 22Q4 34 4 21V9Z" stroke="#8adbd9" strokeWidth="2.4"/>
   <path d="M28 14H15v15h13M15 21.5h10" stroke="white" strokeWidth="3"/>
   <circle cx="29" cy="21.5" r="2" fill="#8adbd9"/>
  </svg>
  <div><strong>EviTrace</strong><small>Government Analyst Department</small></div>
 </div>
}
export function PasswordField(props:InputHTMLAttributes<HTMLInputElement>){
 const [visible,toggle]=useState(false)
 return <div className="desk-password"><label htmlFor="gad-login-password">Password</label>
 <div><input {...props} id="gad-login-password" type={visible?'text':'password'}/>
 <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>toggle(!visible)}>{visible?'Hide':'Show'}</button></div></div>
}
