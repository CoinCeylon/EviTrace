import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect,tables} from './connect.mjs';
import {createConfidentialRecords,loadConfidentialKey} from '../blockchain/confidential-records.mjs';

function ensure(ok,message){if(!ok)throw Error(message);}
const quote=x=>'"'+x.replaceAll('"','""')+'"';
const digest=(row,cols)=>createHash('sha256').update(JSON.stringify(cols.map(k=>{
    const x=row[k];
    if(x instanceof Uint8Array)return ['bytes',Buffer.from(x).toString('hex')];
    return x==null?null:String(x);
}))).digest('hex');
function readSource(dir){
    const file=join(dir,'cardano-staging.sqlite');
    for(const path of [dir,file,join(dir,'wallet-bindings.json'),join(dir,'deployment.json')]){
        const s=lstatSync(path);
        ensure((path===dir?s.isDirectory():s.isFile())&&s.uid===process.getuid()&&!(s.mode&0o077),'Check private paths and permissions');
    }
    const deployment=JSON.parse(readFileSync(join(dir,'deployment.json'),'utf8'));
    ensure(deployment.network==='preprod','Expected Preprod');
    const bindings=JSON.parse(readFileSync(join(dir,'wallet-bindings.json'),'utf8'));
    const db=new DatabaseSync(file,{readOnly:true});
    try{
        db.exec('BEGIN');
        ensure(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok'&&!db.prepare('PRAGMA foreign_key_check').get(),'Invalid SQLite snapshot');
        const names=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>r.name);
        ensure(names.every(x=>tables.includes(x))&&names.includes('gad_cardano_accounts'),'Unknown SQLite schema');
        const data=new Map(tables.map(t=>[t,names.includes(t)?db.prepare('SELECT * FROM '+t).all():[]]));
        for(const account of data.get('gad_cardano_accounts')){
            ensure(bindings.some(b=>b.userId===account.user_id&&b.role===account.role),'Account binding mismatch');
        }
        const key=loadConfidentialKey(dir);
        ensure(key,'Missing confidential key');
        const records=createConfidentialRecords({db:{exec(){},prepare:s=>db.prepare(s)},key});
        key.fill(0);
        for(const r of data.get('gad_confidential_records'))records.get(r.transfer_id,r.kind,r.version);
        for(const rows of data.values())for(const r of rows)if(r.record)JSON.parse(r.record);
        return data;
    }finally{db.close();}
}
export async function migrate({dir,url,mode='check',localTest=false}){
    ensure(['check','dry-run','apply'].includes(mode),'Unknown mode');
    const source=readSource(dir);
    const summary=Object.fromEntries([...source].map(([t,rows])=>[t,rows.length]));
    if(mode==='check')return summary;
    const client=await connect(url,localTest);
    try{
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout='5s'");
        await client.query('LOCK TABLE '+tables.join(',')+' IN ACCESS EXCLUSIVE MODE');
        for(const table of tables){
            ensure(!(await client.query('SELECT 1 FROM '+table+' LIMIT 1')).rowCount,'Target must be empty');
        }
        for(const [table,rows] of source){
            if(!rows.length)continue;
            const cols=Object.keys(rows[0]);
            const sql='INSERT INTO '+table+' ('+cols.map(quote).join(',')+') VALUES ('+cols.map((_,i)=>'$'+(i+1)).join(',')+')';
            for(const row of rows)await client.query(sql,cols.map(k=>row[k] instanceof Uint8Array?Buffer.from(row[k]):row[k]));
            const copied=(await client.query('SELECT * FROM '+table)).rows;
            const hashes=list=>list.map(r=>digest(r,cols)).sort().join(',');
            ensure(hashes(rows)===hashes(copied),'Checksum mismatch');
        }
        const next=1+Math.max(0,...source.get('gad_registry_requests').map(r=>r.sequence));
        ensure(Number.isSafeInteger(next),'Invalid sequence');
        await client.query('ALTER TABLE gad_registry_requests ALTER COLUMN sequence RESTART WITH '+next);
        await client.query(mode==='apply'?'COMMIT':'ROLLBACK');
        return summary;
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
    finally{await client.end();}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
    const mode=process.argv[2]||'check';
    try{
        const counts=await migrate({dir:resolve(process.env.GAD_CARDANO_DATA_DIR),url:process.env.GAD_POSTGRES_URL,mode});
        console.table(counts);
        console.log({check:'Local validation passed. No connection made.','dry-run':'Remote checks passed. Rolled back.',apply:'Import committed and verified.'}[mode]);
    }catch(e){
        const reason=['Check private paths and permissions','Invalid SQLite snapshot','Unknown SQLite schema','Target must be empty','Account binding mismatch','Expected direct gad-migration URL','Wrong branch','Checksum mismatch','Missing confidential key'].includes(e.message)?e.message:'Verify source, key, direct branch URL and destination before retrying.';
        console.error('Import incomplete.',reason);process.exitCode=1;
    }
}
