import pg from 'pg';
export const branch='br-sparkling-resonance-bisf1rjk';
export const tables=['gad_cardano_accounts','gad_cardano_operations','gad_cardano_receipts',
    'gad_cardano_examinations','gad_registry_requests','gad_utxo_reservations',
    'gad_notification_outbox','gad_confidential_records','gad_peer_notices','gad_peer_dispatch'];
export async function connect(url,localTest=false){
    const u=new URL(url);
    const local=localTest && u.hostname==='127.0.0.1' && u.pathname==='/gad_test';
    if(!local && (u.hostname!=='ep-steep-haze-bipqcgq2.c-5.ap-southeast-1.aws.neon.tech' ||
        u.pathname!=='/neondb'||!u.password))throw Error('Expected direct gad-migration URL');
    if(!['postgres:','postgresql:'].includes(u.protocol))throw Error('Expected PostgreSQL');
    const client=new pg.Client({host:u.hostname,port:Number(u.port||5432),user:decodeURIComponent(u.username),
        password:decodeURIComponent(u.password),database:u.pathname.slice(1),connectionTimeoutMillis:12000,
        statement_timeout:15000,idle_in_transaction_session_timeout:30000,
        ssl:local?false:{rejectUnauthorized:true},enableChannelBinding:!local});
    client.on('error',()=>{client.disconnected=true;});
    try{
        await client.connect();
        const {rows:[r]}=await client.query("SELECT current_setting('neon.branch_id',true) AS branch");
        if(!local && r.branch!==branch)throw Error('Wrong branch');
        await client.query('SET search_path TO gad, pg_catalog');
        const result=await client.query("SELECT tablename FROM pg_tables WHERE schemaname='gad'");
        if(!tables.every(t=>result.rows.some(row=>row.tablename===t)))throw Error('GAD schema missing');
        return client;
    }catch(e){await client.end().catch(()=>{});throw e;}
}
