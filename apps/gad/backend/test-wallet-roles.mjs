import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createGad} from './server.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const inspection={condition:'Intact',sealCondition:'Intact',sealNumber:'SEAL-002',discrepancy:''};
const parent=process.env.GAD_TEST_DATABASE_URL;
async function harness(fn,options={}){const dir=await mkdtemp(path.join(tmpdir(),'gad-wallet-'));let app,base,pool,dbName,databaseUrl='';try{if(parent){const {Pool}=await import('pg');pool=new Pool({connectionString:parent});dbName='gad_wallet_test_'+randomUUID().replaceAll('-','');await pool.query('CREATE DATABASE '+dbName);const url=new URL(parent);url.pathname='/'+dbName;databaseUrl=url.toString()}
 async function start(){app=await createGad({dir,databaseUrl,treasurerPassword:'GadDemo-2026!',...options});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+app.server.address().port+'/api/v1'}
 async function req(p,b,cookie,status=200){const r=await fetch(base+p,{headers:{...(cookie?{cookie}:{}),...(b!==undefined?{'Content-Type':'application/json'}:{})},...(b!==undefined?{method:'POST',body:JSON.stringify(b)}:{})});assert.equal(r.status,status,`${p}: expected ${status}, got ${r.status} ${r.status!==status?await r.text():''}`);return r}
 const login=async(user,password='GadDemo-2026!')=>(await req('/auth/login',{user,password})).headers.get('set-cookie').split(';')[0];async function restart(){await app.close();app=null;await start()}await start();await fn({req,login,restart,get app(){return app}})
 }finally{if(app)await app.close();if(pool){if(dbName)await pool.query('DROP DATABASE IF EXISTS '+dbName+' WITH (FORCE)');await pool.end()}await rm(dir,{recursive:true,force:true})}}
const route='/transfers/TR-002/';const data=async r=>(await r).json();
test('five roles, admin boundaries, all four event authorizations, report confirmation, persistence and recipient permissions',()=>harness(async h=>{
 const {req,login,restart}=h;let o=await login('GAD-OFFICER-01'),e=await login('GAD-EXAMINER-01'),s=await login('GAD-SUPERVISOR-01'),t=await login('GAD-TREASURER-01'),a=await login('GAD-ADMIN-01'),other=await login('GAD-EXAMINER-02'),ra=await login('RECIPIENT-A'),rb=await login('RECIPIENT-B');
 const queue=async c=>data(req('/wallet/queue',undefined,c));const tx=async(c,id)=>(await queue(c)).transactions.find(x=>x.intent.id===id);const act=async(c,x,action,status=200,reason='')=>data(req('/wallet/action',{id:x.intent.id,intentHash:x.intentHash,action,reason},c,status));
 const acc=await data(req('/admin/accounts',undefined,a));assert.equal(acc.length,9);assert.ok(!acc.some(x=>x.passwordHash||x.salt));await req('/admin/accounts',undefined,o,403);await req('/admin/accounts',{action:'create',user:'TREASURER-02',role:'treasurer',password:'NewDemoPassword!'},a,400);await req('/admin/accounts',{action:'set-active',user:'GAD-TREASURER-01',active:false,reason:'Test'},a,403);await req('/admin/accounts',{action:'create',user:'GAD-NEW-EXAMINER',role:'examiner',password:'NewDemoPassword!'},a);const newE=await login('GAD-NEW-EXAMINER','NewDemoPassword!');assert.ok((await data(req('/examiners',undefined,o))).includes('GAD-NEW-EXAMINER'));await req('/admin/accounts',{action:'set-active',user:'GAD-NEW-EXAMINER',active:false,reason:'Inactive test'},a);await req('/auth/me',undefined,newE,401);assert.ok(!(await data(req('/examiners',undefined,o))).includes('GAD-NEW-EXAMINER'));await req('/transfers/incoming',undefined,t,403);await req('/workflow',undefined,a,403);await req('/wallet/queue',undefined,a,403);
 await req('/transfers/TR-003/decision',{decision:'REJECTED',reason:''},o,400);await req('/transfers/TR-003/decision',{decision:'REJECTED',reason:'Missing verification'},o);await req(route+'inspection',inspection,o);await req(route+'decision',{decision:'ACCEPTED',inspection},o);await req(route+'assignment',{examiner:'GAD-EXAMINER-01'},o,409);await req(route+'transactions/TR-002-RECEIPT',{status:'Confirmed'},o,403);
 let x=await tx(o,'TR-002-RECEIPT');assert.equal(x.status,'Awaiting initiator');assert.equal((await queue(t)).transactions.length,0);await act(s,x,'authorize',403);await act(other,x,'authorize',403);await req('/wallet/action',{id:x.intent.id,intentHash:'0'.repeat(64),action:'authorize'},o,409);x=await act(o,x,'authorize');assert.equal(x.approvals.length,1);await act(o,x,'authorize',403);assert.equal((await queue(t)).transactions.length,0);await act(s,x,'reject',400);x=await act(s,x,'reject',200,'Review required');assert.equal(x.status,'Rejected');assert.equal((await queue(t)).transactions.length,0);let old=x.intentHash;x=await act(o,x,'retry');assert.notEqual(x.intentHash,old);assert.equal(x.approvals.length,0);assert.equal(x.history.length,1);x=await act(o,x,'authorize');x=await act(s,x,'authorize');assert.equal(x.status,'Awaiting treasurer');assert.equal((await queue(t)).transactions.length,1);await act(t,x,'reject',403);await act(s,x,'authorize',403);await act(t,x,'simulate-confirm',409);await req(route+'assignment',{examiner:'GAD-EXAMINER-01'},o,409);x=await act(t,x,'authorize');assert.equal(x.status,'Submitted');assert.equal(x.approvals.length,3);assert.ok(x.approvals.every(a=>a.intentHash===x.intentHash));assert.equal((await queue(t)).balanceLovelace,99820000);await req(route+'assignment',{examiner:'GAD-EXAMINER-01'},o,409);x=await act(t,x,'simulate-fail');assert.equal((await queue(t)).balanceLovelace,100000000);x=await act(o,x,'retry');
 async function finish(id,origin){let x=await tx(origin,id);x=await act(origin,x,'authorize');x=await act(s,x,'authorize');x=await act(t,x,'authorize');assert.equal(x.status,'Submitted');x=await act(t,x,'simulate-confirm');assert.equal(x.status,'Confirmed');assert.equal(new Set(x.approvals.map(a=>a.actor)).size,3);return x}
 await finish('TR-002-RECEIPT',o);let r=await data(req(route+'assignment',{examiner:'GAD-EXAMINER-01'},o));await req(route+'examination',{status:'Under Examination'},e,403);await req(route+'assignment-review',{revision:r.assignment.revision,decision:'Approved'},s);await req(route+'examination',{status:'Under Examination'},other,403);await req(route+'examination',{status:'Under Examination'},e);await finish('TR-002-EXAM',e);await req(route+'examination',{status:'Completed',findings:'Fictional USB examination.'},e);await finish('TR-002-COMPLETE',e);
 r=await data(req(route+'report-preview',{findings:'Demo report v1.'},e));let stamp={sha256:r.report.sha256,version:r.report.version};await req(route+'report-submit',stamp,e);await req(route+'report-review',{...stamp,decision:'Corrections required',reason:'Clarify'},s);r=await data(req(route+'report-preview',{findings:'Demo report v2 revised.'},e));stamp={sha256:r.report.sha256,version:r.report.version};await req(route+'report-submit',stamp,e);await req(route+'report-review',{...stamp,decision:'Approved'},s);await req(route+'report-issue',stamp,e,403);r=await data(req(route+'report-issue',stamp,s));assert.equal(r.exam.status,'Completed');assert.equal(r.reportReview.status,'Awaiting blockchain');const file=route+'files/'+r.report.reportId;await req(file,undefined,ra,403);await req(file,undefined,t,403);await req(route+'report-preview',{findings:'Changed'},e,409);await finish('TR-002-REPORT',e);const bytes=Buffer.from(await (await req(file,undefined,ra)).arrayBuffer());assert.equal(hash(bytes),stamp.sha256);await req(file,undefined,rb,403);assert.equal((await queue(t)).balanceLovelace,99280000);assert.equal((await data(req(route+'events',undefined,o))).verified,true);
 await restart();o=await login('GAD-OFFICER-01');t=await login('GAD-TREASURER-01');a=await login('GAD-ADMIN-01');assert.equal((await h.app.db.get('TR-002')).exam.status,'Report Issued');assert.equal((await queue(t)).balanceLovelace,99280000);assert.equal((await queue(t)).transactions.filter(x=>x.status==='Confirmed').length,4);assert.ok((await data(req('/admin/accounts',undefined,a))).find(x=>x.user==='GAD-NEW-EXAMINER').active===false);assert.equal(hash(Buffer.from(await (await req(file,undefined,o)).arrayBuffer())),stamp.sha256);assert.equal((await data(req(route+'events',undefined,o))).verified,true)
}));

test('insufficient demo balance leaves supervisor-approved fee request pending',()=>harness(async h=>{const {req,login}=h;const o=await login('GAD-OFFICER-01'),s=await login('GAD-SUPERVISOR-01'),t=await login('GAD-TREASURER-01');await req(route+'inspection',inspection,o);await req(route+'decision',{decision:'ACCEPTED',inspection},o);const list=await data(req('/wallet/queue',undefined,o));const x=list.transactions[0];const b={id:x.intent.id,intentHash:x.intentHash,action:'authorize'};await req('/wallet/action',b,o);await req('/wallet/action',b,s);await req('/wallet/action',b,t,409);const q=await data(req('/wallet/queue',undefined,t));assert.equal(q.transactions[0].status,'Awaiting treasurer');assert.equal(q.transactions[0].approvals.length,2);assert.equal(q.balanceLovelace,0);await req(route+'assignment',{examiner:'GAD-EXAMINER-01'},o,409)}, {demoBalanceLovelace:0}));
test('legacy issued record survives startup without invented wallet approvals',()=>harness(async h=>{const {req,login,restart}=h;const r=await h.app.db.get('TR-002');r.workflowVersion=2;r.decision={decision:'ACCEPTED',officerRef:'GAD-OFFICER-01'};r.exam={status:'Report Issued'};r.transactions={'TR-002-RECEIPT':{status:'Confirmed',simulation:true}};await h.app.db.put(r);await restart();const x=await h.app.db.get('TR-002');assert.equal(x.workflowVersion,3);assert.equal(x.exam.status,'Report Issued');assert.equal(x.transactions['TR-002-RECEIPT'].intent,undefined);assert.match(x.legacyWorkflow,/before five-role/);const t=await login('GAD-TREASURER-01');assert.equal((await data(req('/wallet/queue',undefined,t))).transactions.length,0);await restart();assert.equal((await h.app.db.get('TR-002')).workflowVersion,3)}));


test('wallet connection API validates authentication, roles, networks and requests', () =>
  harness(async h => {
    const { req, login } = h;

    // Synthetic addresses for format validation only.
    // These do not represent verified blockchain identities.
    const valid = {
      cardanoAddress: 'addr_test1' + 'q'.repeat(100),
      cardanoNetworkId: 0,
      midnightAddress: 'mn_addr_preprod1' + 'q'.repeat(60),
      midnightConnection: {
        status: 'connected',
        networkId: 'preprod'
      }
    };

    const endpoint = '/wallet/connect';

    let checks = 0;

    // 1. Authentication
    await req(endpoint, valid, undefined, 401);
    checks++;

    // 2-5. Authorized operational roles
    const examiner = await login('GAD-EXAMINER-01');
    const supervisor = await login('GAD-SUPERVISOR-01');
    const officer = await login('GAD-OFFICER-01');
    const treasurer = await login('GAD-TREASURER-01');

    for (const cookie of [
      examiner, supervisor, officer, treasurer
    ]) {
      const result = await data(
        req(endpoint, valid, cookie)
      );

      assert.deepEqual(result, {
        message: 'Wallet information received',
        ownershipVerified: false
      });

      checks++;
    }

    // 6-7. Restricted roles
    const admin = await login('GAD-ADMIN-01');
    const recipient = await login('RECIPIENT-A');

    await req(endpoint, valid, admin, 403);
    checks++;

    await req(endpoint, valid, recipient, 403);
    checks++;

    // 8. Reject Cardano mainnet
    await req(endpoint, {
      ...valid,
      cardanoNetworkId: 1
    }, examiner, 400);
    checks++;

    // 9. Reject incorrect Midnight network
    await req(endpoint, {
      ...valid,
      midnightConnection: {
        status: 'connected',
        networkId: 'mainnet'
      }
    }, examiner, 400);
    checks++;

    // 10. Reject malformed address
    await req(endpoint, {
      ...valid,
      cardanoAddress: 'invalid-address'
    }, examiner, 400);
    checks++;

    // 11. Reject missing fields
    const missing = { ...valid };
    delete missing.midnightAddress;

    await req(endpoint, missing, examiner, 400);
    checks++;

    // 12. Reject unexpected fields
    await req(endpoint, {
      ...valid,
      unexpected: true
    }, examiner, 400);
    checks++;

    const base =
      'http://127.0.0.1:' +
      h.app.server.address().port +
      '/api/v1';

    // 13. Reject malformed JSON
    const malformed = await fetch(base + endpoint, {
      method: 'POST',
      headers: {
        Cookie: examiner,
        'Content-Type': 'application/json'
      },
      body: '{"invalid":',
      signal: AbortSignal.timeout(10000)
    });

    assert.equal(malformed.status, 400);
    await malformed.text();
    checks++;

    // 14. Reject cross-origin mutation
    const crossOrigin = await fetch(base + endpoint, {
      method: 'POST',
      headers: {
        Cookie: examiner,
        'Content-Type': 'application/json',
        Origin: 'https://example.invalid'
      },
      body: JSON.stringify(valid),
      signal: AbortSignal.timeout(10000)
    });

    assert.equal(crossOrigin.status, 403);
    await crossOrigin.text();
    checks++;

    // 15. Reject incorrect HTTP method
    await req(endpoint, undefined, examiner, 405);
    checks++;

    assert.equal(checks, 15);
    console.log('Wallet API checks: 15/15 passed');
  })
);
