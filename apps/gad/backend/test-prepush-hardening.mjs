import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createNotificationOutbox } from './blockchain/notification-outbox.mjs';
import { checkUnrelatedActions } from './blockchain/review-policy.mjs';

test('Review blocks unrelated certificate, withdrawal and governance actions',()=>{
    for(const field of ['withdrawals','certificates','proposalProcedures','votingProcedures','update','donation','currentTreasuryValue'])assert.throws(()=>checkUnrelatedActions({[field]:[{fixture:true}]},'RECORD_REPORT'),/Unrelated/);
    assert.equal(checkUnrelatedActions({certificates:[],withdrawals:{entries:[]}},'ACCEPT_EVIDENCE'),true);
});
test('Review blocks mint outside Registry initialization and mainnet network ID',()=>{
    assert.throws(()=>checkUnrelatedActions({mint:{entries:[['fixture','1']]}},'ASSIGN_EXAMINER'),/Unexpected mint/);
    assert.throws(()=>checkUnrelatedActions({networkId:1},'RECORD_REPORT'),/network/);
    assert.equal(checkUnrelatedActions({networkId:0},'RECORD_REPORT'),true);
});
test('Outbox holds stale acceptance without deleting it and recovers when finalized',t=>{
    const db=new DatabaseSync(':memory:');t.after(()=>db.close());
    let active=true,tx='a'.repeat(64);
    const receipts={get:transferId=>({transferId,status:'ACCEPTED',receipt:{transactionId:tx}}),canAssignExaminer:()=>active};
    const outbox=createNotificationOutbox({db,receipts});const event=outbox.capture('TR-1');
    assert.equal(outbox.pending()[0].eventId,event);
    active=false;assert.deepEqual(outbox.pending(),[]);
    active=true;assert.equal(outbox.pending()[0].eventId,event);
    tx='b'.repeat(64);assert.deepEqual(outbox.pending(),[]);
    tx='a'.repeat(64);outbox.acknowledge(event);assert.deepEqual(outbox.pending(),[]);
});
