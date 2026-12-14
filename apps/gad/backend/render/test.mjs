import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {restore,files,fingerprint} from './private-files.mjs';
const fixture=[Buffer.from('{"network":"preprod"}\n'),Buffer.from('[]'),Buffer.alloc(32,7)];
const read=n=>fixture[files.indexOf(n)].toString('base64')+'\n';
const hash=fingerprint(fixture[0]);
test('recover exact bytes privately and clean up',()=>{
    const {dir,clean}=restore(read,hash);
    try{
        assert.equal(statSync(dir).mode&0o777,0o700);
        for(const [i,name] of files.entries()){
            const path=join(dir,name);
            assert.equal(statSync(path).mode&0o777,0o600);
            assert.deepEqual(readFileSync(path),fixture[i]);
        }
    }finally{clean();}
    assert.ok(!existsSync(dir));
});
test('block wrong deployment, malformed encoding and short key',()=>{
    assert.throws(()=>restore(read,'wrong'));
    for(const data of ['bad%%','YQ=='])assert.throws(()=>restore(n=>n===files[2]?data:read(n),hash));
});
