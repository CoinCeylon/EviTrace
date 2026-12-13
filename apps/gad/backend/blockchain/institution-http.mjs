import {createHmac,timingSafeEqual} from 'node:crypto';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const MAX=800_000;
export function institutionalSignature(secret,timestamp,path,body){
    need(Buffer.isBuffer(secret)&&secret.length===32&&Number.isSafeInteger(timestamp)&&typeof path==='string'&&Buffer.isBuffer(body)&&body.length<=MAX,'Invalid authentication input');
    return createHmac('sha256',secret).update('EviTrace/PoliceB/GAD/transport/v1\0POST\0').update(path).update('\0').update(String(timestamp)).update('\0').update(body).digest('hex');
}
// Explicitly approved machine-to-machine protocol. No browser cookies, no CORS and no user-supplied proof status.
export function createInstitutionHttp({receiver,outbox,release,secret,approvedProtocol,allowReport,hasIngress,clock=Date.now}={}){
    need(approvedProtocol===true&&Buffer.isBuffer(secret)&&secret.length===32&&typeof receiver?.receive==='function'&&typeof outbox?.pending==='function'&&typeof outbox?.recover==='function'&&typeof outbox?.acknowledge==='function'&&typeof release?.getPackage==='function'&&typeof allowReport==='function'&&typeof hasIngress==='function','Approved transport configuration required');
    const key=Buffer.from(secret); const sender=Object.freeze({institution:'police-b'});
    const paths=new Set(['/integration/v1/transfers','/integration/v1/notifications/pending','/integration/v1/notifications/ack','/integration/v1/reports/get']);
    function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
    async function handler(req,res){
        const route=req.url;
        if(!paths.has(route))return json(res,404,{error:'Unavailable'});
        if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
        if(req.headers.origin||req.headers.cookie||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,403,{error:'Machine authentication required'});
        const rawTime=req.headers['x-evitrace-timestamp'],sig=req.headers['x-evitrace-signature'];
        const timestamp=Number(rawTime);
        if(typeof rawTime!=='string'||!/^[0-9]{13}$/.test(rawTime)||!Number.isSafeInteger(timestamp)||Math.abs(clock()-timestamp)>300000||!hex(sig))return json(res,401,{error:'Invalid authentication'});
        const chunks=[];let length=0;
        try{
            if(Number(req.headers['content-length'])>MAX)return json(res,413,{error:'Request too large'});
            for await(const c of req){length+=c.length;if(length>MAX){req.destroy();return;}chunks.push(c);}
            const body=Buffer.concat(chunks);
            const expected=institutionalSignature(key,timestamp,route,body);
            if(!timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(expected,'hex'))||Math.abs(clock()-timestamp)>300000)return json(res,401,{error:'Invalid authentication'});
            if(route==='/integration/v1/transfers'){
                const handoff=req.headers['x-evitrace-handoff-signature'];
                if(!hex(handoff))return json(res,401,{error:'Handoff authentication required'});
                return json(res,200,await receiver.receive({body,timestamp,signature:handoff}));
            }
            const data=JSON.parse(body.toString('utf8'));need(data&&typeof data==='object'&&!Array.isArray(data),'Invalid body');
            if(route.endsWith('/pending')){
                need(Object.keys(data).length===0,'Unexpected fields');outbox.recover();
                return json(res,200,{events:outbox.pending().filter(e=>hasIngress(e.transferId)===true)});
            }
            if(route.endsWith('/ack')){
                need(Object.keys(data).length===1&&hex(data.eventId),'Invalid acknowledgement');
                // Repeat ACKs are safe, including after network timeout. Scope checked in trusted outbox lookup.
                need(typeof outbox.acknowledgeScoped==='function'&&outbox.acknowledgeScoped(data.eventId,hasIngress)===true,'Unknown acknowledgement');
                return json(res,200,{acknowledged:true});
            }
            need(Object.keys(data).length===1&&id(data.transferId)&&hasIngress(data.transferId)===true&&allowReport(data.transferId)===true,'Report access denied');
            return json(res,200,await release.getPackage(sender,data.transferId));
        }catch{if(!res.headersSent&&!res.destroyed)json(res,409,{error:'Request could not be verified or completed'});}
    }
    return Object.freeze({handler,isSender:session=>session===sender});
}
