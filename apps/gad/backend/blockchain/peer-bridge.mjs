import {createHash,timingSafeEqual} from 'node:crypto';
const valid=x=>typeof x==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const check=x=>{if(!x)throw Error('Invalid institutional exchange');};
const keyOK=x=>typeof x==='string' && /^[!-~]{24,256}$/.test(x);
const matches=(x,y)=>keyOK(x)&&keyOK(y)&&timingSafeEqual(Buffer.from(hash(x)),Buffer.from(hash(y)));
const base='/api/inter-institution/';
const audit='/api/oversight/evidence';
const institution=x=>typeof x==='string'?x.toUpperCase().replace('-','_'):'';

export function createPeerStore({db,records,receipts}){
    db.exec(`CREATE TABLE IF NOT EXISTS gad_peer_notices(
        event_digest TEXT PRIMARY KEY, body_digest TEXT NOT NULL, received_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS gad_peer_dispatch(
        token TEXT PRIMARY KEY, state TEXT NOT NULL, created_at INTEGER NOT NULL);`);
    return {
        notice(event,raw){
            const key=hash(event), digest=hash(raw);
            db.prepare('INSERT OR IGNORE INTO gad_peer_notices VALUES(?,?,?)').run(key,digest,Date.now());
            check(db.prepare('SELECT body_digest FROM gad_peer_notices WHERE event_digest=?').get(key).body_digest===digest);
        },
        lookup(id){
            const entry=records.latest(id,'ingress');
            const r=receipts.get(id);
            if(!valid(entry?.verifiedEvidenceId)||!r||entry.envelope.transferId!==id||entry.envelope.assetUnit!==r.assetUnit)return null;
            return {transfer_id:id,evidence_id:entry.verifiedEvidenceId,asset_unit:r.assetUnit,
                current_status:r.status,verified_at:entry.verifiedAt};
        },
        reserve(token){
            return db.prepare("INSERT OR IGNORE INTO gad_peer_dispatch VALUES(?,'UNCERTAIN',?)").run(token,Date.now()).changes===1;
        },
        delivered(token){
            db.prepare("UPDATE gad_peer_dispatch SET state='DELIVERED' WHERE token=?").run(token);
        }
    };
}

export function createPeerHandler({store,peerKey,oversightKey,scope=[]}){
    check(keyOK(peerKey)&&(!oversightKey||(keyOK(oversightKey)&&oversightKey!==peerKey))&&scope.every(valid));
    return async function peer(req,res){
        const send=(code,data={error:'Unavailable'})=>{
            res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});
            res.end(JSON.stringify(data));
        };
        try {
            const h=req.headers;
            if('origin' in h||'cookie' in h)return send(403);
            if(req.url===base+'transfers/notify'){
                if(req.method!=='POST')return send(405);
                if(!matches(h['x-api-key'],peerKey)||institution(h['x-institution-id'])!=='POLICE_B')return send(401);
                if(!/^application\/json(?:;|$)/i.test(h['content-type']||''))return send(415);
                let size=0;
                const chunks=[];
                for await(const c of req){
                    size+=c.length;
                    if(size>131072)return send(413);
                    chunks.push(c);
                }
                const raw=Buffer.concat(chunks);
                let body;
                try{body=JSON.parse(raw.toString('utf8'));}catch{return send(400);}
                const e=body?.evidence,t=body?.transfer_event;
                if(!valid(e?.evidence_id)||!valid(e.case_id)||!valid(t?.event_id)||
                    institution(t.from_institution)!=='POLICE_B'||institution(t.to_institution)!=='GAD'||
                    (t.evidence_id!==undefined&&t.evidence_id!==e.evidence_id))return send(422);
                // A shared peer key does not prove sender identity or custody.
                store.notice(t.event_id,raw);
                return send(202,{status:'PENDING_VERIFIED_HANDOFF',custody_changed:false});
            }
            if(req.method!=='GET'||!req.url.startsWith(audit))return send(404);
            if(!matches(h['x-oversight-key'],oversightKey))return send(401);
            const rows=[...new Set(scope)].map(id=>store.lookup(id)).filter(Boolean);
            if(req.url===audit)return send(200,{institution_id:'GAD',count:rows.length,evidence:rows});
            const found=rows.filter(r=>req.url===audit+'/'+r.evidence_id+'/audit');
            if(!found.length)return send(404);
            return send(200,{institution:{institution_id:'GAD'},scope:'VERIFIED_INGRESS_AND_LOCAL_STATUS_ONLY',
                evidence:{evidence_id:found[0].evidence_id},events:found.map(r=>({...r,event_type:'VERIFIED_INGRESS'}))});
        }catch{return send(409);}
    };
}

export function policeClient({origin,key,request=fetch}){
    const url=new URL(origin);
    check(url.protocol==='https:'&&url.origin===origin&&keyOK(key));
    async function call(path,data){
        const response=await request(origin+base+path,{
            method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
            headers:{'X-Api-Key':key,'X-Institution-Id':'GAD','Content-Type':'application/json'},
            body:data?JSON.stringify(data):undefined
        });
        check(response.ok);
        return response.json();
    }
    return {
        async evidence(id){
            check(valid(id));
            const result=await call('evidence/'+id);
            check(result.evidence?.evidence_id===id);
            check(institution(result.institution_id)==='POLICE_B');
            return result;
        },
        async send(kind,data){
            check(kind==='receipt'||kind==='report');
            const result=await call(kind==='receipt'?'transfers/acknowledge':'reports',data);
            if(kind==='receipt')check(result.acknowledged===true&&result.evidence_id===data.evidence_id&&
                result.current_status==='TRANSFERRED_CONFIRMED'&&valid(result.ack_event_id));
            else check(result.report?.evidence_id===data.evidence_id&&result.report.report_file_hash===data.report_file_hash&&
                result.report.report_commitment===data.report_commitment&&result.report.tx_id===data.tx_id);
        }
    };
}

// Operator-scoped dispatch. Police POSTs create new rows on every request.
// Never automatically retry an ambiguous response or mark the HMAC outbox delivered.
export async function dispatch({id,kind,store,client,outbox,getPackage}){
    check(valid(id)&&['receipt','report'].includes(kind));
    const row=store.lookup(id);
    check(row?.current_status==='ACCEPTED');
    const evidence_id=row.evidence_id;
    const remote=await client.evidence(evidence_id);
    check(remote.evidence.asset_unit===row.asset_unit);
    const event=remote.events.findLast(e=>e.event_type==='TRANSFER_INITIATED');
    check(event?.event_id===id&&institution(event.from_institution)==='POLICE_B'&&institution(event.to_institution)==='GAD');
    check(remote.evidence.current_status===(kind==='receipt'?'IN_TRANSIT':'TRANSFERRED_CONFIRMED'));
    let data;
    if(kind==='receipt'){
        outbox.recover();
        const event=outbox.pending().find(e=>e.transferId===id&&e.status==='ACCEPTED');
        check(event&&/^[a-f0-9]{64}$/.test(event.transactionId));
        data={evidence_id,from_institution:'POLICE_B',to_institution:'GAD',tx_id:event.transactionId};
    }else{
        const p=await getPackage(id);
        check(p.transferId===id&&p.assetUnit===row.asset_unit&&p.authorization==='VERIFIED_FOR_RELEASE'&&p.verificationPolicy==='CARDANO_ONLY');
        data={evidence_id,gad_institution_id:'GAD',report_file_hash:hash(Buffer.from(p.pdfBase64,'base64')),
            report_commitment:p.reportCommitment,salt:p.salt,tx_id:p.cardanoTransactionId};
    }
    if(kind==='report')check(!remote.reports.some(r=>r.tx_id===data.tx_id||r.report_commitment===data.report_commitment));
    const token=hash(JSON.stringify([kind,id,data.tx_id]));
    if(!store.reserve(token))return 'ALREADY_RESERVED';
    await client.send(kind,data);
    store.delivered(token);
    return 'DELIVERED';
}
