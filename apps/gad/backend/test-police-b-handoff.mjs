import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createReceiptWorkflow} from './blockchain/receipt-workflow.mjs';
import {createConfidentialRecords} from './blockchain/confidential-records.mjs';
import {createVerifiedIngress} from './blockchain/verified-ingress.mjs';
import {policeBCommitmentV1,handoffSignature,parsePoliceBHandoff,createPoliceBHandoffReceiver} from './blockchain/police-b-handoff.mjs';
const timestamp=1_800_000_000_000;
const secret=Buffer.alloc(32,7); // disposable fixture only
const tx='a'.repeat(64),policy='b'.repeat(56),asset='c'.repeat(64),police='d'.repeat(56),gad='e'.repeat(56);
function fixture(t){
  const db=new DatabaseSync(':memory:'); t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
  const deployment={network:'preprod',networkId:0,evidence:{policyId:policy,address:'fixture-address'},institutions:[{id:'police-b',institution:{treasury:police}},{id:'gad',institution:{treasury:gad}}]};
  const file=Buffer.from('Fictional evidence only'),fileHash=createHash('sha256').update(file).digest('hex');
  const m={assetUnit:policy+asset,evidenceRef:{transactionId:tx,outputIndex:0},attachments:[{id:'FILE-1',sha256:fileHash,base64:file.toString('base64')}],openings:{
    evidence:{salt:'11'.repeat(32),payload:{evidence_id:'EV-TEST',file_hash:fileHash,evidence_type:'Fictional',seal_ref:'SEAL-TEST'}},
    caseLink:{salt:'22'.repeat(32),payload:{case_id:'CASE-TEST',evidence_id:'EV-TEST',seed_tx_hash:'9'.repeat(64),seed_output_index:1}},
    event:{salt:'33'.repeat(32),payload:{event_id:'EVT-TEST',event_type:'TRANSFER_INITIATED',evidence_id:'EV-TEST',from_institution:'police-b',to_institution:'gad'}}}};
  const commitment=(domain,x)=>policeBCommitmentV1(domain,x.payload,x.salt);
  const datum={assetName:asset,custodian:police,pendingRecipient:gad,evidenceCommitment:commitment('evitrace:evidence:v1',m.openings.evidence),caseLinkCommitment:commitment('evitrace:case-link:v1',m.openings.caseLink),eventCommitment:commitment('evitrace:event:v1',m.openings.event)};
  const utxo={input:{txHash:tx,outputIndex:0},output:{address:deployment.evidence.address,amount:[{unit:m.assetUnit,quantity:'1'}],plutusData:'fixture-inline-datum'}};
  const state={utxo,datum},observation={transactionId:tx,validContract:true,confirmations:10,outputs:[structuredClone(utxo)]};
  const receipts=createReceiptWorkflow({db,deployment}),records=createConfidentialRecords({db,key:Buffer.alloc(32,5)});
  const persistent={createIngress:opts=>createVerifiedIngress({db,records,receipts,...opts})};
  const options={persistent,deployment,readCurrentEvidence:async()=>structuredClone(state),observeTransaction:async()=>structuredClone(observation),minimumConfirmations:3,secret,approvedProtocol:true,approvedSharedDeployment:true,clock:()=>timestamp};
  const receiver=createPoliceBHandoffReceiver(options);
  function request(payload=m,when=timestamp,key=secret){const body=Buffer.from(JSON.stringify(payload));return {body,timestamp:when,signature:handoffSignature(key,when,body)};}
  return {db,m,state,observation,receipts,records,options,receiver,request};
}
test('Police B v1 commitment matches original braces-free sorted encoding',()=>{
  assert.equal(policeBCommitmentV1('evitrace:event:v1',{z:1,a:'x'},'00'.repeat(32)),'e336741535234a2f9a5e5379b119bceefaa195205ffa40858a113bfaef9c3f6a');
  assert.throws(()=>policeBCommitmentV1('evitrace:event:v1',{nested:{a:1}},'00'.repeat(32)));
});
test('Authenticated handoff verifies three openings, creates encrypted receipt and retries idempotently',async t=>{
  const f=fixture(t); const result=await f.receiver.receive(f.request());
  assert.deepEqual(result,{transferId:'EVT-TEST',status:'AWAITING_ACCEPTANCE'});
  assert.deepEqual(await f.receiver.receive(f.request()),result);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM gad_cardano_receipts').get().n,1);
  assert.equal(f.records.latest('EVT-TEST','ingress').envelope.expectedSeal,'SEAL-TEST');
  assert.equal(f.records.latest('EVT-TEST','ingress').version,1);
  assert.equal(f.records.latest('EVT-TEST','ingress').verifiedEvidenceId,'EV-TEST');
  const row=f.db.prepare('SELECT ciphertext FROM gad_confidential_records').get();
  assert.ok(!Buffer.from(row.ciphertext).includes(Buffer.from('SEAL-TEST')));
});
test('Wrong secret, modified raw body, stale timestamp and missing approval fail closed',async t=>{
  const f=fixture(t);await assert.rejects(f.receiver.receive(f.request(f.m,timestamp,Buffer.alloc(32,8))),/authentication/);
  const altered=f.request();altered.body=Buffer.concat([altered.body,Buffer.from(' ')]);
  await assert.rejects(f.receiver.receive(altered),/authentication/);
  await assert.rejects(f.receiver.receive(f.request(f.m,timestamp-300001)),/expired/);
  assert.throws(()=>createPoliceBHandoffReceiver({...f.options,approvedProtocol:false}),/approval/);
  assert.equal(f.receipts.get('EVT-TEST'),null);
});
test('Authenticated changes to committed seal, case or event salt still fail ledger checks',async t=>{
  const f=fixture(t);
  for(const change of [m=>m.openings.evidence.payload.seal_ref='WRONG',m=>m.openings.caseLink.payload.case_id='WRONG',m=>m.openings.event.salt='44'.repeat(32)]){
    const m=structuredClone(f.m);change(m);await assert.rejects(f.receiver.receive(f.request(m)),/commitment mismatch/);
  }
  assert.equal(f.receipts.get('EVT-TEST'),null);
});
test('Reject tampered file, extra attachment, null transfer event or wrong destination',async t=>{
  const f=fixture(t);
  for(const change of [m=>m.attachments[0].base64=Buffer.from('wrong').toString('base64'),m=>m.attachments.push(m.attachments[0]),m=>m.openings.event.payload.event_id=null,m=>m.openings.event.payload.to_institution='police-a']){
    const m=structuredClone(f.m);change(m);await assert.rejects(f.receiver.receive(f.request(m)));
  }
  assert.equal(f.receipts.get('EVT-TEST'),null);
});
test('Authenticated manifest cannot substitute for confirmations or correct pending custodian',async t=>{
  const f=fixture(t);f.observation.confirmations=1;await assert.rejects(f.receiver.receive(f.request()),/not confirmed/);
  f.observation.confirmations=10;f.state.datum.pendingRecipient=null;await assert.rejects(f.receiver.receive(f.request()),/state mismatch/);
  assert.equal(f.receipts.get('EVT-TEST'),null);
});
test('Evidence changes during verification prevent local intake',async t=>{
  const f=fixture(t);let reads=0;
  const receiver=createPoliceBHandoffReceiver({...f.options,readCurrentEvidence:async()=>{const s=structuredClone(f.state);if(++reads===2)s.datum.version=2;return s;}});
  await assert.rejects(receiver.receive(f.request()),/changed during verification/);
  assert.equal(f.receipts.get('EVT-TEST'),null);
});

test('Canonical receiver rejects legacy datum and accepts canonical datum after independent verification',async t=>{
  const f=fixture(t);
  const {canonicalCommitment,CANONICAL_PROFILE}=await import('./blockchain/common-commitments.mjs');
  const receiver=createPoliceBHandoffReceiver({...f.options,commitmentProfile:CANONICAL_PROFILE});
  await assert.rejects(receiver.receive(f.request()),/commitment mismatch/);
  assert.equal(f.receipts.get('EVT-TEST'),null);
  for(const [key,domain,opening] of [['evidenceCommitment','evidence',f.m.openings.evidence],['caseLinkCommitment','case-link',f.m.openings.caseLink],['eventCommitment','event',f.m.openings.event]]){
    f.state.datum[key]=canonicalCommitment('evitrace:'+domain+':v1',opening.payload,opening.salt);
  }
  await assert.rejects(f.receiver.receive(f.request()),/commitment mismatch/);
  assert.equal(f.receipts.get('EVT-TEST'),null);
  assert.equal((await receiver.receive(f.request())).status,'AWAITING_ACCEPTANCE');
});
