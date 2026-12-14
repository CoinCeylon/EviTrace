import {workerData} from 'node:worker_threads';
import {connect} from './connect.mjs';
const {port,url,localTest}=workerData;
let client,transaction=false;
function translate(sql){
    let n=0;
    const ignore=/^INSERT OR IGNORE /i.test(sql);
    return sql.replace(/^INSERT OR IGNORE /i,'INSERT ')
        .replace(/json_extract\(record,\s*'\$\.atomicPreparation'\)\s*=\s*1/g,"(record::jsonb->>'atomicPreparation') IN ('true','1')")
        .replace(/json_extract\(record,\s*'\$\.([\w.]+)'\)/g,(_,p)=>"(record::jsonb #>> '{"+p.replaceAll('.',',')+"}')")
        .replace(/json_extract\(record,\s*\?\)/g,"(record::jsonb #>> string_to_array(substr(?::text,3),'.'))")
        .replace(/\?/g,()=>'$'+(++n))+(ignore?' ON CONFLICT DO NOTHING':'');
}
async function run({sql,args}){
    if(sql==='close'){await client?.end();return;}
    if(!client||client.disconnected){
        if(transaction)throw Error('Lost transaction');
        client=await connect(url,localTest);
    }
    if(sql==='BEGIN IMMEDIATE'){
        await client.query('BEGIN');
        transaction=true;
        await client.query('SELECT pg_advisory_xact_lock(17478263)');
        return;
    }
    const r=await client.query(translate(sql),args.map(a=>a instanceof Uint8Array?Buffer.from(a):a));
    if(sql==='COMMIT'||sql==='ROLLBACK')transaction=false;
    return {rows:r.rows,changes:r.rowCount};
}
port.on('message',async msg=>{
    try{port.postMessage({result:await run(msg)});}
    catch(e){
        if(transaction){
            try{await client.query('ROLLBACK');}catch{client.disconnected=true;}
            transaction=false;
        }
        port.postMessage({error:/^[A-Z0-9_]{3,32}$/.test(e.code)?e.code:'CHECK_CONNECTION_OR_BRANCH'});
    }finally{Atomics.store(msg.signal,0,1);Atomics.notify(msg.signal,0);}
});
