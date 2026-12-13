import {Worker,MessageChannel,receiveMessageOnPort} from 'node:worker_threads';
// Staging compatibility layer for synchronous workflow transactions. One worker,
// one session, no replay on disconnect. Only internal SQL templates reach this API.
export function openPostgres(url,localTest=false){
    const {port1,port2}=new MessageChannel();
    const worker=new Worker(new URL('./worker.mjs',import.meta.url),{
        workerData:{port:port2,url,localTest},transferList:[port2],execArgv:[]});
    let closed=false;
    const stop=()=>{closed=true;port1.close();worker.terminate();};
    worker.on('error',stop);
    function call(sql,args=[]){
        if(closed)throw Error('PostgreSQL session unavailable');
        const signal=new Int32Array(new SharedArrayBuffer(4));
        port1.postMessage({sql:sql.trim(),args,signal});
        if(Atomics.wait(signal,0,0,35000)==='timed-out'){
            stop();throw Error('PostgreSQL timeout. Verify state before restarting.');
        }
        const msg=receiveMessageOnPort(port1)?.message;
        if(!msg){stop();throw Error('PostgreSQL session lost');}
        if(msg.error)throw Error('PostgreSQL: '+msg.error);
        return msg.result;
    }
    try{call('SELECT 1');}catch(e){stop();throw e;}
    return {
        exec(sql){
            // Schema and connection policy are installed separately.
            if(/^\s*(PRAGMA |CREATE TABLE IF NOT EXISTS )/i.test(sql))return;
            if(!['BEGIN IMMEDIATE','COMMIT','ROLLBACK'].includes(sql.trim()))throw Error('Unsupported SQL command');
            call(sql);
        },
        prepare(sql){
            const rows=(...args)=>call(sql,args).rows.map(row=>{
                for(const [k,v] of Object.entries(row)){
                    if(v instanceof Uint8Array)row[k]=Buffer.from(v);
                    if(['sequence','created_at','acknowledged_at','received_at'].includes(k)&&
                        typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(+v))row[k]=+v;
                }
                return row;
            });
            return {all:rows,iterate:rows,get:(...args)=>rows(...args)[0],run:(...args)=>call(sql,args)};
        },
        close(){if(!closed)try{call('close');}finally{stop();}}
    };
}
