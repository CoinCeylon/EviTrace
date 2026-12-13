// EviTrace GAD assembled runtime smoke test (offline fixture only).
// Run after the frontend build: node --test apps/gad/backend/test-assembled-staging.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { InstitutionKind, createCardanoDeploymentConfig } from '@evitrace/blockchain-sdk';
import { openPersistentStaging } from './blockchain/staging-persistence.mjs';
import { attachStagingFrontend } from './blockchain/staging-frontend.mjs';
import { createGad } from './server.mjs';

process.umask(0o077);
const mesh = createRequire(import.meta.resolve('@evitrace/blockchain-sdk'))('@meshsdk/core-cst');
await mesh.Crypto.ready();
const hex = n => randomBytes(n).toString('hex');
function signer(role) {
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    const bytes=publicKey.export({type:'spki',format:'der'}).subarray(-32);
    const paymentKeyHash=mesh.Crypto.Ed25519PublicKey.fromHex(bytes.toString('hex')).hash().hex();
    const addr=mesh.Address.fromBytes('60'+paymentKeyHash);
    const key={toPublic:()=>({bytes:()=>bytes}),sign:input=>({bytes:()=>sign(null,Buffer.from(input,'hex'),privateKey)})};
    return {binding:{userId:'LOCAL-'+role.toUpperCase(),role,address:addr.toBech32(),paymentKeyHash},password:hex(24),proof:payload=>mesh.signData(payload,{key,address:addr})};
}
async function freePort() {
    const socket=createServer();
    await new Promise((resolve,reject)=>{socket.once('error',reject);socket.listen(0,'127.0.0.1',resolve);});
    const port=socket.address().port;
    await new Promise((resolve,reject)=>socket.close(err=>err?reject(err):resolve()));
    return port;
}
test('Assembled staging: five real cryptographic identities, HTTP workspaces, private intake and fail-closed lifecycle', async t=>{
    const dir=mkdtempSync(path.join(tmpdir(),'evitrace-gad-assembled-'));
    let persistent,app;
    t.after(async()=>{try{if(app)await app.close();}finally{try{persistent?.close();}finally{rmSync(dir,{recursive:true,force:true});}}});
    const people=Object.fromEntries(['officer','examiner','supervisor','admin','treasurer'].map(role=>[role,signer(role)]));
    const deployment=createCardanoDeploymentConfig({network:'preprod',institutions:[
        ...['police-a','police-b'].map(id=>({id,kind:InstitutionKind.Police,administrator:hex(28),treasury:hex(28),seed:{transactionId:hex(32),outputIndex:0}})),
        {id:'gad',kind:InstitutionKind.GovernmentAnalyst,administrator:people.admin.binding.paymentKeyHash,treasury:people.treasurer.binding.paymentKeyHash,seed:{transactionId:hex(32),outputIndex:0}}
    ]});
    const save=(name,value)=>writeFileSync(path.join(dir,name),JSON.stringify(value,(_,x)=>typeof x==='bigint'?x.toString():x),{flag:'wx',mode:0o600});
    save('deployment.json',deployment);save('wallet-bindings.json',Object.values(people).map(p=>p.binding));
    writeFileSync(path.join(dir,'confidential.key'),randomBytes(32),{flag:'wx',mode:0o600});
    const port=await freePort(),origin='http://127.0.0.1:'+port;
    const testUrl=process.env.GAD_LOCAL_TEST_URL;
    if(testUrl){
        const u=new URL(testUrl);
        assert.equal(process.env.NODE_ENV,'test');
        assert.equal(u.hostname,'127.0.0.1');
        assert.equal(u.pathname,'/gad_test');
    }
    persistent=openPersistentStaging({directory:dir,allowedOrigin:origin,postgresUrl:testUrl});
    for(const p of Object.values(people))persistent.provisionAccount({userId:p.binding.userId,password:p.password});
    // Test-only synthetic ingress. No real chain state is asserted and this DB is deleted.
    const manifest=Buffer.from('SYNTHETIC TEST ATTACHMENT');
    const envelope=id=>({transferId:id,assetUnit:deployment.evidence.policyId+hex(32),expectedSeal:'LOCAL-FIXTURE-SEAL',evidenceRef:{transactionId:hex(32),outputIndex:0},attachments:[{id:'FIXTURE-DOC',sha256:createHash('sha256').update(manifest).digest('hex'),base64:manifest.toString('base64')}]});
    const a=envelope('LOCAL-FIXTURE-ACCEPT'),b=envelope('LOCAL-FIXTURE-REJECT');
    const fixtureAuth=Symbol('fixture only');
    const ingress=persistent.createIngress({authenticateSender:async ctx=>ctx===fixtureAuth?'police-b':null,verifyLedger:async input=>[a,b].some(e=>e.transferId===input.transferId&&e.assetUnit===input.assetUnit&&e.evidenceRef.transactionId===input.evidenceRef.transactionId&&e.expectedSeal===input.expectedSeal&&e.attachments[0].sha256===input.attachments[0].sha256)});
    await assert.rejects(ingress.receive(null,a));
    await ingress.receive(fixtureAuth,a);await ingress.receive(fixtureAuth,b);
    app=await createGad({mode:'cardano-staging',cardanoRuntime:persistent.runtime});
    attachStagingFrontend({server:app.server,directory:fileURLToPath(new URL('../frontend/dist/',import.meta.url)),allowedOrigin:origin});
    await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(port,'127.0.0.1',resolve);});
    async function request(route,{cookie,body,status=200}={}) {
        const res=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
        const json=await res.json();
        assert.equal(res.status,status,route+' returned '+res.status+' (expected '+status+')');
        return {json,cookie:res.headers.get('set-cookie')?.split(';')[0]};
    }
    const health=(await request('/api/v1/health')).json;
    assert.equal(health.mode,'cardano-staging');assert.equal(health.operational,false);
    const html=await fetch(origin+'/cardano-staging');assert.equal(html.status,200);assert.match(await html.text(),/<html/i);
    await request('/api/v1/cardano/workspace',{status:401});
    const sessions={};
    for(const [role,p] of Object.entries(people)){
        const {json,cookie}=await request('/api/v1/auth/login',{body:{user:p.binding.userId,password:p.password}});
        assert.equal(json.role,role);assert.ok(cookie);
        await request('/api/v1/cardano/workspace',{cookie,status:403});
        const challenge=(await request('/api/v1/cardano/wallet/challenge',{cookie,body:{}})).json;
        assert.equal(challenge.address,p.binding.address);
        const grant=(await request('/api/v1/cardano/wallet/verify',{cookie,body:{challengeId:challenge.challengeId,proof:p.proof(challenge.payloadHex)}})).json;
        assert.equal(grant.verified,true);assert.equal(grant.role,role);
        const workspace=(await request('/api/v1/cardano/workspace',{cookie})).json;
        assert.equal(workspace.role,role);
        const caps=(await request('/api/v1/cardano/capabilities',{cookie})).json;
        assert.equal(caps.operationQueue,true);assert.equal(caps.frontendSigning,false);assert.equal(caps.registryActions,false);
        const queue=(await request('/api/v1/cardano/operations',{cookie})).json;
        assert.deepEqual(queue.operations,[]);
        if(role==='officer')assert.equal(workspace.transfers.length,2);
        else assert.deepEqual(workspace.transfers,[]);
        if(role==='admin')assert.equal(workspace.accounts.length,5);
        else assert.deepEqual(workspace.accounts,[]);
        sessions[role]=cookie;
        console.log('Verified assembled role: '+role);
    }
    // Explicit re-verification and revocation must invalidate prior access.
    const officerCookie=sessions.officer, officer=people.officer;
    const reissue=async()=> (await request('/api/v1/cardano/wallet/challenge',{cookie:officerCookie,body:{}})).json;
    const prove=async(challenge,status=200)=>request('/api/v1/cardano/wallet/verify',{cookie:officerCookie,body:{challengeId:challenge.challengeId,proof:officer.proof(challenge.payloadHex)},status});
    const abandoned=await reissue();
    await request('/api/v1/cardano/workspace',{cookie:officerCookie,status:403});
    const current=await reissue();
    await prove(abandoned,403);
    await request('/api/v1/cardano/wallet/revoke',{cookie:officerCookie,body:{}});
    await prove(current,403);
    await request('/api/v1/cardano/workspace',{cookie:officerCookie,status:403});
    await prove(await reissue());
    await request('/api/v1/cardano/workspace',{cookie:officerCookie});
    console.log('Wallet re-verification and explicit revocation passed');
    const cookie=sessions.officer,privateRoute=id=>'/api/v1/cardano/confidential/'+id,draftRoute=id=>'/api/v1/cardano/drafts/'+id;
    await request(privateRoute(a.transferId)+'/inspection',{cookie,body:{expectedVersion:0,sealNumber:a.expectedSeal,condition:'INTACT',notes:'SYNTHETIC TEST ONLY'}});
    assert.equal((await request(draftRoute(a.transferId),{cookie})).json.canAccept,true);
    const draft=(await request(draftRoute(a.transferId)+'/accept',{cookie,body:{inspectionVersion:1}})).json;
    assert.equal(draft.status,'DRAFT');assert.equal(draft.preparationEnabled,false);
    const rejected=(await request(privateRoute(b.transferId)+'/reject',{cookie,body:{reason:'SYNTHETIC REJECTION TEST'}})).json;
    assert.equal(rejected.receiptStatus,'REJECTED');
    const events=persistent.notificationOutbox.recover();assert.equal(events.length,1);
    assert.equal(persistent.notificationOutbox.pending()[0].transferId,b.transferId);
    assert.equal(persistent.notificationOutbox.pending()[0].status,'REJECTED');
    // No live submission or release route may be active in offline staging.
    await request('/api/v1/cardano/operations/'+draft.operationId+'/submit',{cookie:sessions.treasurer,body:{},status:404});
    await request(privateRoute(a.transferId)+'/issue',{cookie:sessions.officer,body:{},status:404});
    // A cross-port browser request is same-site but not same-origin.
    const foreign=await fetch(origin+'/api/v1/auth/me',{headers:{Cookie:sessions.officer,'Sec-Fetch-Site':'same-site'}});
    assert.equal(foreign.status,403);
    const foreignOrigin=await fetch(origin+'/api/v1/auth/me',{headers:{Cookie:sessions.officer,Origin:'http://127.0.0.1:5181'}});
    assert.equal(foreignOrigin.status,403);
    // Login failure keeps the old valid session; successful replacement revokes it.
    await request('/api/v1/auth/login',{cookie:sessions.officer,body:{user:officer.binding.userId,password:'wrong-test-password'},status:401});
    await request('/api/v1/cardano/workspace',{cookie:sessions.officer});
    const oldCookie=sessions.officer;
    const replacement=await request('/api/v1/auth/login',{cookie:oldCookie,body:{user:officer.binding.userId,password:officer.password}});
    assert.notEqual(replacement.cookie,oldCookie);
    await request('/api/v1/auth/me',{cookie:oldCookie,status:401});
    await request('/api/v1/cardano/workspace',{cookie:replacement.cookie,status:403});
    sessions.officer=replacement.cookie;
    console.log('Cross-origin isolation and replacement-session revocation passed');
    for(const sessionCookie of Object.values(sessions)){
        await request('/api/v1/auth/logout',{cookie:sessionCookie,body:{}});
        await request('/api/v1/auth/me',{cookie:sessionCookie,status:401});
    }
});
