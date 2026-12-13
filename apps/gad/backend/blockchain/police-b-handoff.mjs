import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual,TextDecoder} from 'node:util';
import {canonicalCommitment,CANONICAL_PROFILE,LEGACY_PROFILE} from './common-commitments.mjs';
import {createPoliceBLedgerVerifier,publicRef} from './preprod-checks.mjs';

const need=(ok,message)=>{if(!ok)throw new Error(message);};
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[0-9a-f]+$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&isDeepStrictEqual(Object.keys(x).sort(),keys.slice().sort());
const label=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x===x.trim()&&!/[\x00-\x1f\x7f]/.test(x);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const MAX_BODY=800_000;
const MAX_FILE=512*1024;

// Compatibility with Police B source archive d7447729. Its canonicalJson
// omits braces around objects. Only the observed flat scalar payloads are
// supported; do not silently substitute standard JSON or accept nested data.
export function policeBCommitmentV1(domain,payload,salt){
    need(['evitrace:evidence:v1','evitrace:case-link:v1','evitrace:event:v1'].includes(domain),'Unknown commitment domain');
    need(hex(salt,64)&&payload&&typeof payload==='object'&&!Array.isArray(payload),'Invalid commitment opening');
    const keys=Object.keys(payload).sort();
    need(keys.every(k=>payload[k]===null||typeof payload[k]==='string'||Number.isSafeInteger(payload[k])),'Unsupported commitment payload');
    const encoded=keys.map(k=>`${JSON.stringify(k)}:${JSON.stringify(payload[k])}`).join(',');
    return createHash('sha256').update(domain).update('\0').update(encoded).update('\0').update(Buffer.from(salt,'hex')).digest('hex');
}

// PROPOSED authenticated handoff format. Not an endpoint implemented by Police B.
// The transport must sign the exact UTF-8 JSON bytes and use TLS or an equivalent
// authenticated private channel. The signature authenticates the sender, not
// custody: custody and commitment openings are independently verified below.
export function handoffSignature(secret,timestamp,body){
    need(Buffer.isBuffer(secret)&&secret.length===32&&Buffer.isBuffer(body)&&body.length>0&&body.length<=MAX_BODY&&Number.isSafeInteger(timestamp)&&timestamp>0,'Invalid handoff signing input');
    return createHmac('sha256',secret).update('EviTrace/PoliceB/GAD/handoff/v1\0').update(String(timestamp)).update('\0').update(body).digest('hex');
}

export function parsePoliceBHandoff(body,profile=LEGACY_PROFILE){
    need(profile===LEGACY_PROFILE||profile===CANONICAL_PROFILE,'Unknown commitment profile');
    const compute=profile===CANONICAL_PROFILE?canonicalCommitment:policeBCommitmentV1;
    need(Buffer.isBuffer(body)&&body.length>0&&body.length<=MAX_BODY,'Invalid handoff size');
    const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
    need(fields(m,['assetUnit','evidenceRef','attachments','openings'])&&hex(m.assetUnit,120)&&fields(m.evidenceRef,['transactionId','outputIndex']),'Invalid handoff envelope');
    const evidenceRef=publicRef(m.evidenceRef);
    need(fields(m.openings,['evidence','caseLink','event']),'Missing commitment openings');
    const {evidence,caseLink,event}=m.openings;
    for(const x of [evidence,caseLink,event])need(fields(x,['payload','salt'])&&hex(x.salt,64),'Invalid opening');
    const e=evidence.payload,c=caseLink.payload,t=event.payload;
    need(fields(e,['evidence_id','file_hash','evidence_type','seal_ref'])&&id(e.evidence_id)&&label(e.evidence_type,100)&&label(e.seal_ref,100)&&(e.file_hash===''||hex(e.file_hash,64)),'Invalid evidence opening');
    need(fields(c,['case_id','evidence_id','seed_tx_hash','seed_output_index'])&&id(c.case_id)&&c.evidence_id===e.evidence_id&&hex(c.seed_tx_hash,64)&&Number.isSafeInteger(c.seed_output_index)&&c.seed_output_index>=0,'Invalid case-link opening');
    need(fields(t,['event_id','event_type','evidence_id','from_institution','to_institution'])&&id(t.event_id)&&t.event_type==='TRANSFER_INITIATED'&&t.evidence_id===e.evidence_id&&t.from_institution==='police-b'&&t.to_institution==='gad','Invalid transfer opening');
    // Police B registration commits one file_hash, not a multi-file manifest.
    // Reject unbound attachments rather than treating their claimed hashes as proof.
    need(Array.isArray(m.attachments)&&m.attachments.length===(e.file_hash===''?0:1),'Unbound or missing attachment');
    for(const a of m.attachments){
        need(fields(a,['id','sha256','base64'])&&id(a.id)&&a.sha256===e.file_hash&&typeof a.base64==='string'&&a.base64.length<=Math.ceil(MAX_FILE/3)*4&&a.base64.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(a.base64),'Invalid attachment');
        const bytes=Buffer.from(a.base64,'base64');
        need(bytes.length>0&&bytes.length<=MAX_FILE&&bytes.toString('base64')===a.base64&&sha(bytes)===e.file_hash,'Attachment hash mismatch');
    }
    const envelope={transferId:t.event_id,assetUnit:m.assetUnit,expectedSeal:e.seal_ref,evidenceRef,attachments:m.attachments};
    const commitments={
        evidenceCommitment:compute('evitrace:evidence:v1',e,evidence.salt),
        caseLinkCommitment:compute('evitrace:case-link:v1',c,caseLink.salt),
        eventCommitment:compute('evitrace:event:v1',t,event.salt),
    };
    return {envelope,commitments};
}

// Internal composition only. No unauthenticated route or live service activation.
// All callbacks and deployment come from trusted server configuration.
export function createPoliceBHandoffReceiver({persistent,deployment,readCurrentEvidence,observeTransaction,minimumConfirmations,secret,approvedProtocol,approvedSharedDeployment,commitmentProfile=LEGACY_PROFILE,clock=Date.now}={}){
    need(approvedProtocol===true&&approvedSharedDeployment===true,'Team approval of handoff protocol and shared deployment required');
    need(typeof persistent?.createIngress==='function'&&Buffer.isBuffer(secret)&&secret.length===32&&typeof clock==='function','Trusted handoff configuration required');
    need(commitmentProfile===LEGACY_PROFILE||commitmentProfile===CANONICAL_PROFILE,'Unknown commitment profile');
    const key=Buffer.from(secret);
    return Object.freeze({async receive({body,timestamp,signature}={}){
        need(Number.isSafeInteger(timestamp)&&Math.abs(clock()-timestamp)<=300_000&&hex(signature,64),'Invalid or expired handoff authentication');
        // Copy body before any asynchronous work. Authenticate before parsing.
        need(Buffer.isBuffer(body)&&body.length>0&&body.length<=MAX_BODY,'Invalid handoff size');
        const raw=Buffer.from(body);
        need(timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(handoffSignature(key,timestamp,raw),'hex')),'Invalid handoff authentication');
        const {envelope,commitments}=parsePoliceBHandoff(raw,commitmentProfile);
        const verifyLedger=createPoliceBLedgerVerifier({deployment,readCurrentEvidence,observeTransaction,minimumConfirmations,
            verifyManifest:(candidate,datum)=>isDeepStrictEqual(candidate,envelope)&&Object.entries(commitments).every(([k,v])=>datum?.[k]===v)});
        // The capability is per-call, never accepted from a remote request.
        const sender=Object.freeze({});
        const ingress=persistent.createIngress({verifiedEvidenceId:JSON.parse(raw.toString("utf8")).openings.evidence.payload.evidence_id,authenticateSender:ctx=>ctx===sender?'police-b':null,verifyLedger});
        return ingress.receive(sender,envelope);
    }});
}
