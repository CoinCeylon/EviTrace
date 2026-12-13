import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
function requireThat(ok,msg){if(!ok)throw new Error(msg);}
// INTERNAL adapter contract, not the Police B wire protocol. The caller supplies trusted
// authentication and independent, current on-chain verification; neither is client-provided.
export function createVerifiedIngress({db,records,receipts,authenticateSender,verifyLedger,verifiedEvidenceId}={}){
    requireThat(db&&records&&receipts&&typeof authenticateSender==="function"&&typeof verifyLedger==="function","Trusted ingress dependencies required");
    async function receive(senderContext,input){
        requireThat(await authenticateSender(senderContext)==="police-b","Police B authentication required");
        requireThat(input&&id(input.transferId)&&hash(input.assetUnit,120)&&typeof input.expectedSeal==="string"&&input.expectedSeal.trim()&&input.expectedSeal.length<=200,"Invalid transfer identity");
        const ref=input.evidenceRef;
        requireThat(ref&&hash(ref.transactionId,64)&&Number.isSafeInteger(ref.outputIndex)&&ref.outputIndex>=0,"Invalid evidence reference");
        requireThat(Array.isArray(input.attachments)&&input.attachments.length<=20,"Invalid attachments");
        let total=0;const seen=new Set();
        const attachments=input.attachments.map(a=>{
            requireThat(a&&id(a.id)&&!seen.has(a.id)&&hash(a.sha256,64)&&typeof a.base64==="string"&&a.base64.length<=700000&&a.base64.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(a.base64),"Invalid attachment encoding");
            seen.add(a.id);const bytes=Buffer.from(a.base64,"base64");total+=bytes.length;
            requireThat(total<=512*1024&&bytes.length>0&&bytes.toString("base64")===a.base64&&createHash("sha256").update(bytes).digest("hex")===a.sha256,"Attachment integrity or size mismatch");
            return {id:a.id,sha256:a.sha256,base64:a.base64};
        }).sort((a,b)=>a.id.localeCompare(b.id));
        const envelope={transferId:input.transferId,assetUnit:input.assetUnit,expectedSeal:input.expectedSeal.trim(),evidenceRef:{transactionId:ref.transactionId,outputIndex:ref.outputIndex},attachments};
        // Callback must check current state, custody Police B, pending GAD, exact NFT/reference,
        // expected commitments and authenticity of the confidential metadata/attachment manifest.
        requireThat(await verifyLedger(structuredClone(envelope))===true,"Independent transfer verification failed");
        db.exec("BEGIN IMMEDIATE");
        try{
            const previous=records.latest(envelope.transferId,"ingress"),receipt=receipts.get(envelope.transferId);
            if(previous||receipt){
                requireThat(previous&&receipt&&isDeepStrictEqual(previous.envelope,envelope)&&receipt.assetUnit===envelope.assetUnit,"Conflicting transfer identity");
                if(verifiedEvidenceId){
                    requireThat(!previous.verifiedEvidenceId||previous.verifiedEvidenceId===verifiedEvidenceId,"Conflicting evidence identity");
                    if(!previous.verifiedEvidenceId)records.append(envelope.transferId,"ingress",previous.version,
                        {envelope,verifiedEvidenceId,verifiedAt:previous.verifiedAt});
                }
            }else{
                receipts.registerVerifiedTransfer({transferId:envelope.transferId,assetUnit:envelope.assetUnit});
                records.append(envelope.transferId,"ingress",0,{envelope,...(verifiedEvidenceId?{verifiedEvidenceId}:{}),verifiedAt:new Date().toISOString()});
            }
            db.exec("COMMIT");return {transferId:envelope.transferId,status:receipts.get(envelope.transferId).status};
        }catch(e){db.exec("ROLLBACK");throw e;}
    }
    return Object.freeze({receive});
}
