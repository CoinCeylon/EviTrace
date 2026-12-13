import {randomBytes} from "node:crypto";
import {decodeReportPdf,reportCommitment,verifyStoredReport} from "./confidential-records.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function fail(status,message){throw Object.assign(new Error(message),{status});}
function requireThat(ok,status,message){if(!ok)fail(status,message);}
function exact(value,keys){return !!value&&typeof value==="object"&&!Array.isArray(value)&&JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());}
function field(value,max,required=true){requireThat(typeof value==="string"&&value.length<=max&&(!required||value.trim().length>0),400,"Invalid confidential field");return value.trim();}
function version(x){requireThat(Number.isSafeInteger(x)&&x>=0,400,"Invalid expected version");return x;}

export function createConfidentialApi({db,records,requireIdentity,receipts,examinations,registryWorkflow,releasePolicy="HYBRID"}={}) {
    requireThat(db&&records&&typeof requireIdentity==="function"&&receipts&&examinations&&registryWorkflow,500,"Trusted confidential services required");
    function atomic(fn){db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value;}catch(e){db.exec("ROLLBACK");throw e;}}
    function appliedAssignment(exam){
        if(!exam?.assignment?.operationId)return false;
        const row=db.prepare("SELECT status,record FROM gad_cardano_operations WHERE operation_id=?").get(exam.assignment.operationId);
        if(row?.status!=="APPLIED")return false;
        const record=JSON.parse(row.record);
        return record.status==="APPLIED"&&examinations.checkApplicationApplied(record)===true;
    }
    function context(grant,transferId){
        requireThat(id(transferId),400,"Invalid transfer ID");
        const receipt=receipts.get(transferId);
        requireThat(receipt,404,"Confidential record unavailable");
        const exam=examinations.get(transferId);
        if(grant.role==="officer")return {receipt,exam};
        if(grant.role==="examiner")requireThat(exam?.assignment?.examinerKeyHash===grant.paymentKeyHash&&appliedAssignment(exam),404,"Confidential record unavailable");
        else if(grant.role==="supervisor")requireThat(registryWorkflow.current()?.datum?.supervisor===grant.paymentKeyHash&&appliedAssignment(exam),404,"Confidential record unavailable");
        else fail(403,"Confidential records unavailable for this role");
        return {receipt,exam};
    }
    function reportState(transferId){
        const report=records.latest(transferId,"report"), review=records.latest(transferId,"review");
        if(!report)return null;
        verifyStoredReport(transferId,report);
        const currentReview=review?.reportVersion===report.version&&review.reportCommitment===report.commitment?review:null;
        // Approval is a local workflow event, not an on-chain signature or proof.
        const status=currentReview?.decision==="approve"?"APPROVED_LOCAL":currentReview?.decision==="return"?"RETURNED_FOR_CORRECTION":"AWAITING_REVIEW";
        return {version:report.version,commitment:report.commitment,createdAt:report.createdAt,status,reviewVersion:review?.version??0,review:currentReview?{decision:currentReview.decision,comment:currentReview.comment,at:currentReview.createdAt}:null};
    }
    function summary(grant,transferId,c){
        if(grant.role==="officer")return {transferId,role:grant.role,receiptStatus:c.receipt.status,inspection:records.latest(transferId,"inspection"),rejection:records.latest(transferId,"rejection"),report:null,findings:null,release:"BLOCKED"};
        const findings=records.latest(transferId,"findings");
        return {transferId,role:grant.role,examinationStatus:c.exam.status,findings,report:reportState(transferId),release:releasePolicy==="CARDANO_ONLY"?"BLOCKED_LIVE_CARDANO_RELEASE_UNAVAILABLE":"BLOCKED_MIDNIGHT_AND_LIVE_CARDANO_UNAVAILABLE"};
    }
    async function get(session,transferId){const grant=await requireIdentity(session);return summary(grant,transferId,context(grant,transferId));}
    async function getPdf(session,transferId,reportVersion){
        const grant=await requireIdentity(session);context(grant,transferId);
        requireThat(["examiner","supervisor"].includes(grant.role),403,"Report access denied");
        requireThat(Number.isSafeInteger(reportVersion)&&reportVersion>0,400,"Invalid report version");
        const report=records.get(transferId,"report",reportVersion);
        requireThat(report,404,"Report unavailable");
        // Internal review copy only, never a final report issuance.
        return {version:reportVersion,pdfBase64:verifyStoredReport(transferId,report).toString("base64"),classification:"CONFIDENTIAL_INTERNAL_REVIEW_COPY"};
    }
    async function change(session,transferId,action,input){
        const grant=await requireIdentity(session);
        // No asynchronous gap after the live authorization check and before the DB transaction.
        return atomic(()=>{
            const c=context(grant,transferId),at=new Date().toISOString();
            const actor={userId:grant.userId,role:grant.role,paymentKeyHash:grant.paymentKeyHash,createdAt:at};
            const awaiting=c.receipt.status==="AWAITING_ACCEPTANCE"&&!c.receipt.operationId;
            function append(kind,expected,value){
                version(expected);
                requireThat((records.latest(transferId,kind)?.version??0)===expected,409,"Record changed; reload before retrying");
                return records.append(transferId,kind,expected,{...actor,...value});
            }
            if(action==="inspection"){
                requireThat(grant.role==="officer",403,"Officer required");
                requireThat(awaiting,409,"Receipt is not awaiting acceptance");
                requireThat(exact(input,["expectedVersion","sealNumber","condition","notes"]),400,"Unexpected inspection fields");
                requireThat(["INTACT","DAMAGED","MISMATCH","OTHER"].includes(input.condition),400,"Invalid condition");
                append("inspection",input.expectedVersion,{sealNumber:field(input.sealNumber,200),condition:input.condition,notes:field(input.notes,4000,false)});
            }else if(action==="reject"){
                requireThat(grant.role==="officer",403,"Officer required");requireThat(awaiting,409,"Receipt is not awaiting acceptance");
                requireThat(exact(input,["reason"]),400,"Unexpected rejection fields");
                append("rejection",0,{reason:field(input.reason,4000)});
                // Atomic compare-and-set in the canonical receipt table. No custody transfer, no Treasury operation.
                const updated={...c.receipt,status:"REJECTED",rejectedAt:at};
                const result=db.prepare("UPDATE gad_cardano_receipts SET record=? WHERE transfer_id=? AND operation_id IS NULL AND record=?").run(JSON.stringify(updated),transferId,JSON.stringify(c.receipt));
                requireThat(result.changes===1,409,"Receipt changed concurrently");
            }else if(action==="findings"){
                requireThat(grant.role==="examiner",403,"Assigned Examiner required");
                requireThat(c.exam.status==="EXAMINATION_IN_PROGRESS",409,"Examination must be in progress");
                requireThat(exact(input,["expectedVersion","notes"]),400,"Unexpected findings fields");
                append("findings",input.expectedVersion,{notes:field(input.notes,16000)});
            }else if(action==="report"){
                requireThat(grant.role==="examiner",403,"Assigned Examiner required");
                requireThat(c.exam.status==="EXAMINATION_COMPLETED",409,"Examination must be complete and not yet recorded on Cardano");
                requireThat(exact(input,["expectedVersion","pdfBase64"]),400,"Unexpected report fields");
                const current=reportState(transferId);
                requireThat(!current||current.status==="RETURNED_FOR_CORRECTION",409,"Current report is already awaiting review or approved");
                version(input.expectedVersion);
                let pdf;try{pdf=decodeReportPdf(input.pdfBase64);}catch{fail(400,"Invalid PDF envelope or size (maximum 1 MiB)");}
                const salt=randomBytes(32),next=input.expectedVersion+1;
                append("report",input.expectedVersion,{pdfBase64:pdf.toString("base64"),salt:salt.toString("hex"),commitment:reportCommitment(transferId,next,pdf,salt)});
            }else if(action==="review"){
                requireThat(grant.role==="supervisor",403,"Active Supervisor required");
                requireThat(c.exam.status==="EXAMINATION_COMPLETED",409,"Examination is not ready for review");
                requireThat(exact(input,["expectedVersion","reportVersion","reportCommitment","decision","comment"]),400,"Unexpected review fields");
                requireThat(["approve","return"].includes(input.decision),400,"Invalid review decision");
                const current=reportState(transferId);
                requireThat(current?.status==="AWAITING_REVIEW"&&current.version===input.reportVersion&&current.commitment===input.reportCommitment,409,"Report changed or already reviewed");
                append("review",input.expectedVersion,{reportVersion:current.version,reportCommitment:current.commitment,decision:input.decision,comment:field(input.comment,4000,input.decision==="return")});
            }else fail(400,"Unknown confidential action");
            return summary(grant,transferId,context(grant,transferId));
        });
    }
    // Trusted future integration boundary, not exposed over HTTP. No client can set approval or proof status.
    // The commitment format and required proof rules must be agreed with the shared SDK before use.
    function approvedReport(transferId){
        const state=reportState(transferId),review=records.latest(transferId,"review"),exam=examinations.get(transferId);
        if(state?.status!=="APPROVED_LOCAL"||!appliedAssignment(exam)||registryWorkflow.current()?.datum?.supervisor!==review?.paymentKeyHash)return null;
        return {transferId,version:state.version,reportCommitment:state.commitment,supervisorKeyHash:review.paymentKeyHash};
    }
    return Object.freeze({get,getPdf,change,approvedReport});
}
