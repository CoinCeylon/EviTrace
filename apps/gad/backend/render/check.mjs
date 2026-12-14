import {readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {restore,fingerprint} from './private-files.mjs';
import {openPersistentStaging} from '../blockchain/staging-persistence.mjs';
import {connect,branch} from '../postgres/connect.mjs';
process.umask(0o077);
let restored,client,app,phase='private files';
try{
    const dir=process.env.GAD_CARDANO_DATA_DIR||join(homedir(),'.local/share/evitrace/gad-preprod-live');
    const read=name=>{
        const file=join(dir,name);
        const st=lstatSync(file);
        if(!st.isFile()||st.mode&0o077||st.uid!==process.getuid())throw Error();
        return readFileSync(file);
    };
    const hash=fingerprint(read('deployment.json'));
    if(hash!=='74773b79c950499bc7393682ea07c286b9fb067cf9b4d3945ce368358eaa90b5')throw Error();
    restored=restore(name=>read(name).toString('base64'),hash);
    const bindings=JSON.parse(read('wallet-bindings.json'));
    phase='direct Neon connection';
    const url=process.env.GAD_POSTGRES_URL;
    client=await connect(url);
    await client.query('BEGIN READ ONLY');
    phase='account and binding checks';
    const {rows}=await client.query('SELECT user_id,role FROM gad_cardano_accounts WHERE active=1');
    for(const role of ['admin','officer','examiner','supervisor','treasurer']){
        if(!rows.some(r=>r.role===role&&bindings.some(b=>b.role===role&&b.userId===r.user_id)))throw Error();
    }
    await client.query('ROLLBACK');
    await client.end();client=null;
    phase='Cardano staging backend';
    app=openPersistentStaging({directory:restored.dir,postgresUrl:url,releasePolicy:'CARDANO_ONLY'});
    if(!app.confidentialApi)throw Error();
    console.log('PASS: staging backend opened on '+branch+'. All five roles match wallet account IDs. No server started.');
}catch{
    console.error('Check failed at '+phase+'. No credentials printed.');
    process.exitCode=1;
}finally{app?.close();restored?.clean();await client?.end();}
