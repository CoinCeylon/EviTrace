import {createHash} from 'node:crypto';
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function need(ok,msg){if(!ok)throw new Error(msg);}
// Pull/ack transport boundary. Consumers must deduplicate stable event IDs.
export function createNotificationOutbox({db,receipts,clock=Date.now}={}){
    need(db&&typeof receipts?.get==='function'&&typeof receipts?.canAssignExaminer==='function','Trusted receipt store required');
    db.exec(`CREATE TABLE IF NOT EXISTS gad_notification_outbox(event_id TEXT PRIMARY KEY, transfer_id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL, created_at INTEGER NOT NULL, acknowledged_at INTEGER);`);
    function currentDecision(transferId){
        const receipt=receipts.get(transferId);
        if(receipt?.status==='REJECTED')return {transferId,status:'REJECTED'};
        if(receipt?.status==='ACCEPTED'&&receipts.canAssignExaminer(transferId)&&hash(receipt.receipt?.transactionId))return {transferId,status:'ACCEPTED',transactionId:receipt.receipt.transactionId};
        return null;
    }
    function capture(transferId){
        need(validId(transferId),'Invalid transfer ID');
        db.exec('BEGIN IMMEDIATE');
        try{
            const payload=currentDecision(transferId);
            if(!payload){db.exec('COMMIT');return null;}
            const json=JSON.stringify(payload),eventId=createHash('sha256').update(JSON.stringify(['EviTrace/GAD/receipt-notification/v1',payload])).digest('hex');
            db.prepare('INSERT INTO gad_notification_outbox(event_id,transfer_id,payload,created_at) VALUES (?,?,?,?) ON CONFLICT(transfer_id) DO NOTHING').run(eventId,transferId,json,clock());
            const saved=db.prepare('SELECT * FROM gad_notification_outbox WHERE transfer_id=?').get(transferId);
            need(saved.event_id===eventId&&saved.payload===json,'Conflicting receipt notification');
            db.exec('COMMIT');return eventId;
        }catch(e){db.exec('ROLLBACK');throw e;}
    }
    // Recovery scan for final decisions even after an interruption before outbox capture.
    function recover(){
        const rows=db.prepare(`SELECT transfer_id FROM gad_cardano_receipts WHERE json_extract(record,'$.status') IN ('ACCEPTED','REJECTED') AND transfer_id NOT IN (SELECT transfer_id FROM gad_notification_outbox) ORDER BY transfer_id`).all();
        return rows.map(row=>capture(row.transfer_id)).filter(Boolean);
    }
    function pending(){
        const events=[];
        // Do not deliver stale decisions after local custody is no longer finalized.
        // Keep them for investigation or recovery; never silently rewrite an event ID.
        for(const row of db.prepare('SELECT event_id,transfer_id,payload FROM gad_notification_outbox WHERE acknowledged_at IS NULL ORDER BY created_at,event_id').iterate()){
            const current=currentDecision(row.transfer_id);
            if(!current||JSON.stringify(current)!==row.payload)continue;
            const expected=createHash('sha256').update(JSON.stringify(['EviTrace/GAD/receipt-notification/v1',current])).digest('hex');
            need(expected===row.event_id,'Receipt notification integrity mismatch');
            events.push({eventId:row.event_id,...current});
            if(events.length===100)break;
        }
        return events;
    }
    // Internal only. Call only after the authenticated remote transport confirms receipt of this ID.
    function acknowledge(eventId){need(hash(eventId),'Invalid event ID');const r=db.prepare('SELECT acknowledged_at FROM gad_notification_outbox WHERE event_id=?').get(eventId);need(r,'Unknown event');db.prepare('UPDATE gad_notification_outbox SET acknowledged_at=? WHERE event_id=? AND acknowledged_at IS NULL').run(clock(),eventId);return true;}
    function acknowledgeScoped(eventId,allow){
        need(hash(eventId)&&typeof allow==='function','Invalid acknowledgement scope');
        const row=db.prepare('SELECT transfer_id FROM gad_notification_outbox WHERE event_id=?').get(eventId);
        return !!row&&allow(row.transfer_id)===true&&acknowledge(eventId);
    }
    return Object.freeze({capture,recover,pending,acknowledge,acknowledgeScoped});
}
