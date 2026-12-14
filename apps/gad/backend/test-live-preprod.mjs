import test from 'node:test'
import assert from 'node:assert/strict'
import {liveConfig,canAct} from './blockchain/preprod-live.mjs'
import {createCardanoApi} from './blockchain/cardano-api.mjs'
test('network activation is explicit and Preprod only',()=>{
 const env={GAD_ENABLE_PREPROD_OPERATIONS:'1',GAD_RELEASE_POLICY:'CARDANO_ONLY',GAD_ENABLE_POLICE_B_TRANSPORT:'1',GAD_POLICE_B_PROTOCOL_APPROVED:'1',GAD_REPORT_COMMITMENT_APPROVED:'1',BLOCKFROST_PROJECT_ID:'preprodtest',GAD_COLLATERAL_REF:'a'.repeat(64)+'#0'}
 assert.equal(liveConfig({}),null)
 assert.equal(liveConfig(env).minimumConfirmations,3)
 for(const k of Object.keys(env))assert.throws(()=>liveConfig({...env,[k]:'invalid'}))
 assert.throws(()=>liveConfig({...env,GAD_MIN_CONFIRMATIONS:'1'}))
})
test('only bound Treasurer submits reviewed evidence operations',()=>{
 const r={operationType:'ACCEPT_EVIDENCE',status:'READY_FOR_SUBMISSION',atomicPreparation:true,signerRoles:{treasury:'t'}}
 const g={role:'treasurer',paymentKeyHash:'t'}
 assert.ok(canAct(g,r,'submit'))
 for(const role of ['officer','examiner','supervisor','admin'])assert.ok(!canAct({...g,role},r,'submit'))
 assert.ok(!canAct({...g,paymentKeyHash:'other'},r,'submit'))
 assert.ok(!canAct(g,{...r,operationType:'INITIALIZE_REGISTRY'},'submit'))
 assert.ok(!canAct(g,{...r,status:'SUBMITTED'},'submit'))
})
test('live route rejects cross-origin requests and requires exact transaction ID format',async t=>{
 const origin='https://example.org'
 let calls=0
 const app=createCardanoApi({allowedOrigin:origin,walletAuthorization:{issue(){},verify(){}},authenticate:()=>({userId:'u',sessionId:'s'}),liveActions:{execute(){calls++;return {status:'stub'}}}})
 t.after(()=>app.close())
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve))
 const post=(from,body)=>fetch('http://127.0.0.1:'+app.server.address().port+'/api/v1/cardano/live/OP/submit',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)})
 const body={transactionId:'a'.repeat(64)}
 assert.equal((await post('https://other.example',body)).status,403)
 assert.equal((await post(origin,{})).status,400)
 assert.equal((await post(origin,body)).status,200)
 assert.equal(calls,1)
})
