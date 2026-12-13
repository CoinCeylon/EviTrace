import {checkInbound} from './policy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const peer={GAD_ENABLE_PEER_BRIDGE:'1',INTER_INSTITUTION_API_KEY:'a'.repeat(64)};
const both={...peer,GAD_ENABLE_POLICE_B_TRANSPORT:'1',GAD_POLICE_B_PROTOCOL_APPROVED:'1',
    GAD_REPORT_COMMITMENT_APPROVED:'1',GAD_POLICE_B_SECRET_HEX:'b'.repeat(64),BLOCKFROST_PROJECT_ID:'preprodTest'};
test('isolated startup, notice only and separate signed mode',()=>{
    checkInbound({});checkInbound(peer);checkInbound(both);
    assert.throws(()=>checkInbound({...peer,INTER_INSTITUTION_API_KEY:''}));
    assert.throws(()=>checkInbound({...peer,GAD_ENABLE_POLICE_B_TRANSPORT:'1'}));
});
test('no startup dispatch, shared HMAC key or missing approval',()=>{
    assert.throws(()=>checkInbound({...both,GAD_PUSH_ONCE:'receipt/id'}));
    assert.throws(()=>checkInbound({...both,GAD_POLICE_B_SECRET_HEX:peer.INTER_INSTITUTION_API_KEY}));
    assert.throws(()=>checkInbound({...both,GAD_POLICE_B_PROTOCOL_APPROVED:'0'}));
});
