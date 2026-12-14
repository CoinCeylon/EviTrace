import {isDeepStrictEqual} from 'node:util';
import {createHybridReleaseGate} from './hybrid-release.mjs';
import {verifyStoredReport} from './confidential-records.mjs';
function need(ok,msg){if(!ok)throw new Error(msg);}
// Internal authorization only; recipient ACL and actual delivery are separate requirements.
export function createReportReleaseService({store,examinations,confidentialApi,records,verifyCardano,verifyMidnight,authorizeRelease,policy='HYBRID',cardanoOnlyApproved=false,verifySignatures,treasuryKeyHash}={}){
    need(store&&examinations&&confidentialApi&&records&&[verifyCardano,authorizeRelease].every(x=>typeof x==='function'),'Trusted release services required');
    const cardanoOnly=policy==='CARDANO_ONLY';
    need(policy==='HYBRID'||cardanoOnly,'Unknown release policy');
    const key=x=>typeof x==='string'&&/^[a-f0-9]{56}$/.test(x);
    if(cardanoOnly)need(cardanoOnlyApproved===true&&typeof verifySignatures==='function'&&key(treasuryKeyHash),'Explicit Cardano-only approval and trusted signer verifier required');
    const gate=cardanoOnly?null:createHybridReleaseGate({readCardano:id=>store.get(id),verifyMidnight});
    async function snapshot(transferId){
        need(typeof transferId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(transferId),'Invalid transfer ID');
        const exam=examinations.get(transferId),approval=confidentialApi.approvedReport(transferId);
        need(examinations.canIssueReport(transferId)===true&&approval&&exam?.report?.reportCommitment===approval.reportCommitment,'Finalized approved report required');
        const record=await store.get(exam.report.operationId);
        need(record?.subjectId===transferId&&record.status==='APPLIED'&&examinations.checkApplicationApplied(record)===true,'Cardano report operation mismatch');
        const report=records.get(transferId,'report',approval.version);
        need(report?.commitment===approval.reportCommitment,'Report version mismatch');
        verifyStoredReport(transferId,report);
        if(cardanoOnly){
            const roles=record.signerRoles,review=records.latest(transferId,'review');
            const actor=exam.assignment?.examinerKeyHash;
            const expected=[actor,approval.supervisorKeyHash,treasuryKeyHash];
            need(record.operationType==='RECORD_REPORT'&&record.atomicPreparation===true&&/^[a-f0-9]{120}$/.test(record.expectedState?.assetUnit)&&/^[a-f0-9]{64}$/.test(record.expectedTxId)&&record.confirmedOutput?.outputReference?.transactionId===record.expectedTxId&&record.expectedState?.datum?.reportCommitment===approval.reportCommitment&&record.confirmedOutput?.datum?.reportCommitment===approval.reportCommitment,'Exact finalized Cardano report required');
            need(expected.every(key)&&new Set(expected).size===3&&roles?.initiator===actor&&roles?.supervisor===approval.supervisorKeyHash&&roles?.treasury===treasuryKeyHash&&Array.isArray(record.requiredSigners)&&isDeepStrictEqual([...record.requiredSigners].sort(),[...expected].sort()),'Report signer separation mismatch');
            need(report.role==='examiner'&&report.paymentKeyHash===actor&&review?.role==='supervisor'&&review.paymentKeyHash===approval.supervisorKeyHash&&review.userId!==report.userId&&typeof report.userId==='string'&&typeof review.userId==='string'&&review.decision==='approve'&&review.reportVersion===approval.version&&review.reportCommitment===approval.reportCommitment,'Exact distinct author and reviewer required');
            need(await verifySignatures(structuredClone(record))===true,'Report signatures not verified');
        }
        return {approval,record,report};
    }
    async function authorize(session,transferId){
        const first=await snapshot(transferId);const {approval,record}=first;
        const request={transferId,operationId:record.operationId,reportVersion:approval.version,reportCommitment:approval.reportCommitment,cardanoTransactionId:record.expectedTxId};
        need(await authorizeRelease(session,structuredClone(request))===true,'Report release denied');
        need(await verifyCardano(structuredClone(record))===true,'Fresh Cardano confirmation required');
        if(!cardanoOnly)need(await gate(request)===true,'Matching confirmed Midnight proof required');
        need(await verifyCardano(structuredClone(record))===true,'Cardano confirmation changed');
        need(await authorizeRelease(session,structuredClone(request))===true,'Report release denied');
        need(isDeepStrictEqual(await snapshot(transferId),first),'Report approval or confirmation changed');
        return {...request,authorization:'VERIFIED_FOR_RELEASE',...(cardanoOnly?{verificationPolicy:'CARDANO_ONLY',midnightVerified:false}:{})};
    }
    // A package is returned only to the separately authorized transport caller.
    // Never serve it via the public workspace or an unauthenticated URL.
    async function getPackage(session,transferId){
        need(cardanoOnly,'Package delivery requires explicit Cardano-only policy');
        const before=await snapshot(transferId);
        const authorization=await authorize(session,transferId);
        const after=await snapshot(transferId);
        need(isDeepStrictEqual(before,after)&&authorization.reportCommitment===after.report.commitment&&authorization.reportVersion===after.report.version,'Report changed during release');
        need(await authorizeRelease(session,structuredClone(authorization))===true,'Report release denied');
        return {...authorization,assetUnit:after.record.expectedState.assetUnit,pdfBase64:after.report.pdfBase64,salt:after.report.salt,commitmentScheme:'EviTrace/GAD/report/v1'};
    }
    return Object.freeze({authorize,getPackage});
}
