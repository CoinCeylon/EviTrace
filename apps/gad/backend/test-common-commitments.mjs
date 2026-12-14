import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canonicalJson,canonicalCommitment,createCanonicalOpening,CANONICAL_PROFILE,LEGACY_PROFILE} from './blockchain/common-commitments.mjs';
import {parsePoliceBHandoff,policeBCommitmentV1} from './blockchain/police-b-handoff.mjs';
const {vectors}=JSON.parse(readFileSync(new URL('../docs/commitment-test-vectors.json',import.meta.url),'utf8'));
test('Canonical SHA256 agrees with independent fixed vectors across all four domains',()=>{
 for(const v of vectors){assert.equal(canonicalJson(v.payload),v.canonicalJson);assert.equal(canonicalCommitment(v.domain,v.payload,v.salt),v.commitment);assert.notEqual(v.commitment,v.legacyBracesFreeComparison);}
});
test('Canonical sorts recursively including numeric keys, preserves arrays null and bigint',()=>{
 assert.equal(canonicalJson({z:[null,2n,{b:true,a:'x'}],a:{2:'two',10:'ten'}}),'{"a":{"10":"ten","2":"two"},"z":[null,"2",{"a":"x","b":true}]}');
});
test('Canonical rejects unsupported values, invalid domain or salt',()=>{
 for(const v of [undefined,NaN,Infinity,()=>{},new Date(),[,,],{x:undefined}])assert.throws(()=>canonicalJson(v));
 assert.throws(()=>canonicalCommitment('wrong',{},'00'.repeat(32)));assert.throws(()=>canonicalCommitment(vectors[0].domain,{},'0'));assert.throws(()=>canonicalCommitment(vectors[0].domain,[],vectors[0].salt));
});
test('Fresh random salt and exact opening recomputation',()=>{
 const v=vectors[0],a=createCanonicalOpening(v.domain,v.payload),b=createCanonicalOpening(v.domain,v.payload);
 assert.notEqual(a.salt,b.salt);assert.equal(a.commitment,canonicalCommitment(v.domain,v.payload,a.salt));assert.notEqual(a.commitment,canonicalCommitment(v.domain,{...v.payload,seal_ref:'OTHER'},a.salt));
});
test('Handoff selects exactly one server profile, never silently falls back',()=>{
 const [e,c,t]=vectors;
 const payload={...e.payload,file_hash:''};
 const m={assetUnit:'a'.repeat(120),evidenceRef:{transactionId:'b'.repeat(64),outputIndex:0},attachments:[],openings:{evidence:{payload,salt:e.salt},caseLink:{payload:c.payload,salt:c.salt},event:{payload:t.payload,salt:t.salt}}};
 const body=Buffer.from(JSON.stringify(m));
 const canonical=parsePoliceBHandoff(body,CANONICAL_PROFILE),legacy=parsePoliceBHandoff(body,LEGACY_PROFILE);
 assert.equal(canonical.commitments.eventCommitment,t.commitment);assert.equal(legacy.commitments.eventCommitment,t.legacyBracesFreeComparison);
 assert.equal(legacy.commitments.eventCommitment,policeBCommitmentV1(t.domain,t.payload,t.salt));
 assert.notEqual(canonical.commitments.evidenceCommitment,legacy.commitments.evidenceCommitment);
 assert.throws(()=>parsePoliceBHandoff(body,'auto'));
});
