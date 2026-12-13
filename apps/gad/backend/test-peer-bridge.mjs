import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {createPeerHandler,createPeerStore,policeClient,dispatch} from './blockchain/peer-bridge.mjs';
import {attachStagingFrontend} from './blockchain/staging-frontend.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
const key='a'.repeat(32),audit='b'.repeat(32),tx='1'.repeat(64),unit='f'.repeat(120);
function fixture(t){
    const db=new DatabaseSync(':memory:');
    t.after(()=>db.close());
    const records={latest:id=>id==='T1'?{verifiedEvidenceId:'E1',envelope:{transferId:id,assetUnit:unit},private:'PRIVATE'}:null};
    const receipts={get:()=>({status:'ACCEPTED',assetUnit:unit})};
    return {db,store:createPeerStore({db,records,receipts})};
}
test('hosted routes isolate notices, scope audit data and deny browser requests',async t=>{
    const {db,store}=fixture(t);
    const server=createServer((req,res)=>res.end('legacy'));
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const root='http://127.0.0.1:'+server.address().port;
    const directory=mkdtempSync(tmpdir()+'/gad-');
    writeFileSync(directory+'/index.html','ok');
    t.after(()=>{server.close();rmSync(directory,{recursive:true});});
    const peerHandler=createPeerHandler({store,peerKey:key,oversightKey:audit,scope:['T1']});
    attachStagingFrontend({server,directory,allowedOrigin:root,peerHandler});
    const data={evidence:{evidence_id:'E2',case_id:'C1'},transfer_event:{event_id:'T2',from_institution:'POLICE_B',to_institution:'GAD'}};
    const send=(h={})=>fetch(root+'/api/inter-institution/transfers/notify',{method:'POST',
        headers:{'X-Api-Key':key,'X-Institution-Id':'POLICE_B','Content-Type':'application/json',...h},body:JSON.stringify(data)});
    assert.equal((await send({'X-Api-Key':'wrong'})).status,401);
    assert.equal((await send({'X-Institution-Id':'POLICE_A'})).status,401);
    assert.equal((await send({Origin:root})).status,403);
    assert.equal((await send()).status,202);
    assert.equal((await send()).status,202);
    data.evidence.case_id='C2';
    assert.equal((await send()).status,409);
    assert.equal(db.prepare('select count(*) n from gad_peer_notices').get().n,1);
    assert.equal(store.lookup('T2'),null);
    const read=(suffix='',k=audit)=>fetch(root+'/api/oversight/evidence'+suffix,{headers:{'X-Oversight-Key':k}});
    assert.equal((await read('',key)).status,401);
    assert.equal((await (await read()).json()).count,1);
    assert.equal((await read('/E2/audit')).status,404);
    const result=await (await read('/E1/audit')).json();
    assert.equal(result.events[0].transfer_id,'T1');
    assert.ok(!JSON.stringify(result).includes('PRIVATE'));
    assert.equal(await (await fetch(root+'/api/v1/health')).text(),'legacy');
});
function setup(t,kind){
    const {store}=fixture(t), sent=[];
    const state={status:'ACCEPTED',fail:false};
    const client=policeClient({origin:'https://example.invalid',key,request:async(url,options)=>{
        assert.equal(options.headers['X-Institution-Id'],'GAD');
        assert.equal(options.redirect,'error');
        if(options.method==='GET')return Response.json({institution_id:'POLICE_B',evidence:{evidence_id:'E1',asset_unit:unit,
            current_status:kind==='receipt'?'IN_TRANSIT':'TRANSFERRED_CONFIRMED'},reports:[],
            events:[{event_type:'TRANSFER_INITIATED',event_id:'T1',from_institution:'POLICE_B',to_institution:'GAD'}]});
        const data=JSON.parse(options.body);sent.push(data);
        if(state.fail)throw Error('timeout');
        if(kind==='receipt'){
            assert.ok(url.endsWith('/transfers/acknowledge'));
            return Response.json({acknowledged:true,evidence_id:'E1',current_status:'TRANSFERRED_CONFIRMED',ack_event_id:'ACK-1'});
        }
        assert.ok(url.endsWith('/reports'));
        return Response.json({report:data},{status:201});
    }});
    const outbox={recover(){},pending:()=>[{status:state.status,transferId:'T1',transactionId:tx}]};
    const getPackage=async()=>({authorization:'VERIFIED_FOR_RELEASE',verificationPolicy:'CARDANO_ONLY',transferId:'T1',
        assetUnit:unit,pdfBase64:'YWJj',reportCommitment:tx,salt:tx,cardanoTransactionId:tx});
    return {state,sent,run:()=>dispatch({kind,id:'T1',client,store,outbox,getPackage})};
}
test('rejection cannot trigger acknowledgement; acceptance delivers once',async t=>{
    const f=setup(t,'receipt');f.state.status='REJECTED';
    await assert.rejects(f.run());assert.equal(f.sent.length,0);
    f.state.status='ACCEPTED';assert.equal(await f.run(),'DELIVERED');
    assert.equal(await f.run(),'ALREADY_RESERVED');assert.equal(f.sent.length,1);
});
test('report posts metadata only',async t=>{
    const f=setup(t,'report');assert.equal(await f.run(),'DELIVERED');
    assert.equal(f.sent[0].report_file_hash,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.ok(!('pdfBase64' in f.sent[0]));
});
test('timeout prevents blind repost',async t=>{
    const f=setup(t,'receipt');f.state.fail=true;await assert.rejects(f.run());
    assert.equal(await f.run(),'ALREADY_RESERVED');assert.equal(f.sent.length,1);
});
