import {isDeepStrictEqual} from 'node:util';
import {createHybridReleaseGate} from './hybrid-release.mjs';
import {verifyStoredReport} from './confidential-records.mjs';
function need(ok,msg){if(!ok)throw new Error(msg);}
// Internal authorization only; recipient ACL and actual delivery are separate requirements.
export function createReportReleaseService({store,examinations,confidentialApi,records,verifyCardano,verifyMidnight,authorizeRelease}={}){
    need(store&&examinations&&confidentialApi&&records&&[verifyCardano,verifyMidnight,authorizeRelease].every(x=>typeof x==='function'),'Trusted release services required');
    const gate=createHybridReleaseGate({readCardano:id=>store.get(id),verifyMidnight});
    async function snapshot(transferId){
        need(typeof transferId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(transferId),'Invalid transfer ID');
        const exam=examinations.get(transferId),approval=confidentialApi.approvedReport(transferId);
        need(examinations.canIssueReport(transferId)===true&&approval&&exam?.report?.reportCommitment===approval.reportCommitment,'Finalized approved report required');
        const record=await store.get(exam.report.operationId);
        need(record?.subjectId===transferId&&record.status==='APPLIED'&&examinations.checkApplicationApplied(record)===true,'Cardano report operation mismatch');
        const report=records.get(transferId,'report',approval.version);
        need(report?.commitment===approval.reportCommitment,'Report version mismatch');
        verifyStoredReport(transferId,report);
        return {approval,record};
    }
    async function authorize(session,transferId){
        const first=await snapshot(transferId);const {approval,record}=first;
        const request={transferId,operationId:record.operationId,reportVersion:approval.version,reportCommitment:approval.reportCommitment,cardanoTransactionId:record.expectedTxId};
        need(await authorizeRelease(session,structuredClone(request))===true,'Report release denied');
        need(await verifyCardano(structuredClone(record))===true,'Fresh Cardano confirmation required');
        need(await gate(request)===true,'Matching confirmed Midnight proof required');
        need(await verifyCardano(structuredClone(record))===true,'Cardano confirmation changed');
        need(await authorizeRelease(session,structuredClone(request))===true,'Report release denied');
        need(isDeepStrictEqual(await snapshot(transferId),first),'Report approval or confirmation changed');
        return {...request,authorization:'VERIFIED_FOR_RELEASE'};
    }
    return Object.freeze({authorize});
}
