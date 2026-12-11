import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createLifecycleService} from './blockchain/lifecycle-service.mjs';
import {createNotificationOutbox} from './blockchain/notification-outbox.mjs';
import {createReportReleaseService} from './blockchain/report-release-service.mjs';
import {reportCommitment} from './blockchain/confidential-records.mjs';
function lifecycle(){
    let record={operationId:'OP-1',operationType:'ACCEPT_EVIDENCE',subjectId:'TR-1',status:'DRAFT',expectedTxId:'a'.repeat(64)};let calls=0;
    const options={network:'preprod',commitmentProtocolApproved:true,minimumConfirmations:2,provider:{submitTx(){}},observeTransaction:async()=>null,
        store:{get:async()=>structuredClone(record),submit:async(id,{preflight})=>{if(await preflight(structuredClone(record))!==true)throw Error('Preflight denied');calls++;record.status='SUBMITTED';return structuredClone(record);}},
        workflows:{checkApplicationOperation:()=>true,reconcileOperation:async()=>({...record,status:'SUBMITTED'})},
        prepareFunded:async()=>{record={...record,atomicPreparation:true,status:'AWAITING_SIGNATURES'};},authorize:async()=>true,checkPrepared:async()=>true,preflight:async()=>true};
    return {options,ready(){record={...record,atomicPreparation:true,status:'READY_FOR_SUBMISSION'};},calls:()=>calls};
}
test('Lifecycle requires approved Preprod protocol and trusted services',()=>{const f=lifecycle();assert.throws(()=>createLifecycleService({...f.options,commitmentProtocolApproved:false}));assert.throws(()=>createLifecycleService({...f.options,network:'mainnet'}));});
test('Lifecycle prepares linked operation and does not submit before ready',async()=>{const f=lifecycle(),svc=createLifecycleService(f.options);assert.equal((await svc.prepare({},'OP-1')).status,'AWAITING_SIGNATURES');await assert.rejects(svc.submit({},'OP-1'));assert.equal(f.calls(),0);});
test('Lifecycle denies submission when preflight or authorization fails',async()=>{const f=lifecycle();f.ready();await assert.rejects(createLifecycleService({...f.options,preflight:async()=>false}).submit({},'OP-1'));await assert.rejects(createLifecycleService({...f.options,authorize:async()=>false}).submit({},'OP-1'));assert.equal(f.calls(),0);});
test('Lifecycle delegates authorized submission and reconciliation',async()=>{const f=lifecycle();f.ready();const svc=createLifecycleService(f.options);assert.equal((await svc.submit({},'OP-1')).status,'SUBMITTED');assert.equal(f.calls(),1);assert.equal((await svc.reconcile({},'OP-1')).status,'SUBMITTED');});
test('Outbox recovers final decisions, excludes unfinalized custody and retries until acknowledged',t=>{
    const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('CREATE TABLE gad_cardano_receipts(transfer_id TEXT PRIMARY KEY,record TEXT)');
    const insert=db.prepare('INSERT INTO gad_cardano_receipts VALUES (?,?)');for(const [id,status] of [['R','REJECTED'],['A','ACCEPTED'],['P','ACCEPTED']])insert.run(id,JSON.stringify({transferId:id,status,receipt:{transactionId:'a'.repeat(64)},reason:'private'}));
    const receipts={get:id=>JSON.parse(db.prepare('SELECT record FROM gad_cardano_receipts WHERE transfer_id=?').get(id).record),canAssignExaminer:id=>id==='A'};
    const box=createNotificationOutbox({db,receipts});assert.equal(box.recover().length,2);assert.equal(box.recover().length,0);assert.equal(box.capture('P'),null);
    const pending=box.pending();assert.equal(pending.length,2);assert.deepEqual(box.pending(),pending);assert.ok(!JSON.stringify(pending).includes('private'));
    box.acknowledge(pending[0].eventId);box.acknowledge(pending[0].eventId);assert.equal(box.pending().length,1);assert.equal(createNotificationOutbox({db,receipts}).pending().length,1);
});
function releaseFixture(){
    const pdf=Buffer.from('%PDF-1.4\nfixture\n%%EOF\n'),salt=Buffer.alloc(32,1),commitment=reportCommitment('TR-1',1,pdf,salt);const report={version:1,pdfBase64:pdf.toString('base64'),salt:salt.toString('hex'),commitment};
    const tx='b'.repeat(64),record={operationId:'OP-1',operationType:'RECORD_REPORT',subjectId:'TR-1',status:'APPLIED',expectedTxId:tx,expectedState:{datum:{reportCommitment:commitment}},confirmedOutput:{datum:{reportCommitment:commitment},outputReference:{transactionId:tx}}};
    return {store:{get:async()=>structuredClone(record)},examinations:{get:()=>({report:{operationId:'OP-1',reportCommitment:commitment}}),canIssueReport:()=>true,checkApplicationApplied:()=>true},confidentialApi:{approvedReport:()=>({version:1,reportCommitment:commitment})},records:{get:()=>report},verifyCardano:async()=>true,authorizeRelease:async()=>true,verifyMidnight:async input=>({...input,verified:true,confirmed:true})};
}
test('Report release authorization requires matching trusted confirmations and exact report',async()=>{const f=releaseFixture();assert.equal((await createReportReleaseService(f).authorize({},'TR-1')).authorization,'VERIFIED_FOR_RELEASE');await assert.rejects(createReportReleaseService({...f,verifyMidnight:async()=>null}).authorize({},'TR-1'));await assert.rejects(createReportReleaseService({...f,verifyCardano:async()=>false}).authorize({},'TR-1'));await assert.rejects(createReportReleaseService({...f,authorizeRelease:async()=>false}).authorize({},'TR-1'));});
