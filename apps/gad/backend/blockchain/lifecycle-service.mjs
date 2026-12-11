import { isDeepStrictEqual } from 'node:util';
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function need(ok,msg){if(!ok)throw new Error(msg);}
// Internal composition boundary: no HTTP handler or default network activation.
export function createLifecycleService({store,workflows,prepareFunded,authorize,checkPrepared,preflight,provider,observeTransaction,minimumConfirmations,network,commitmentProtocolApproved}={}){
    need(network==='preprod'&&commitmentProtocolApproved===true,'Approved Preprod commitment protocol required');
    need(store&&workflows&&typeof store.get==='function'&&typeof store.submit==='function'&&typeof workflows.reconcileOperation==='function'&&typeof workflows.checkApplicationOperation==='function','Trusted stores required');
    for(const fn of [prepareFunded,authorize,checkPrepared,preflight,observeTransaction])need(typeof fn==='function','Trusted lifecycle services required');
    need(typeof provider?.submitTx==='function'&&Number.isSafeInteger(minimumConfirmations)&&minimumConfirmations>0,'Trusted ledger configuration required');
    async function read(id){need(validId(id),'Invalid operation ID');const record=await store.get(id);need(record?.operationId===id,'Operation unavailable');return record;}
    async function allowed(session,record,action){need(await authorize({session,record:structuredClone(record),action})===true,'Lifecycle action denied');}
    async function prepare(session,id){
        const draft=await read(id);need(['DRAFT','AWAITING_SIGNATURES'].includes(draft.status),'Operation cannot be prepared');
        await allowed(session,draft,'prepare');
        // Existing funded preparation is responsible for atomic reservation and authorization during construction.
        await prepareFunded(session,id);
        const record=await read(id);need(record.atomicPreparation===true&&record.status==='AWAITING_SIGNATURES'&&record.operationType===draft.operationType&&record.subjectId===draft.subjectId,'Prepared operation mismatch');
        await allowed(session,record,'prepare');
        need(workflows.checkApplicationOperation(record)===true&&await checkPrepared(structuredClone(record))===true,'Prepared transaction policy denied');
        need(isDeepStrictEqual(await read(id),record),'Prepared operation changed');
        return {operationId:id,status:record.status,transactionId:record.expectedTxId};
    }
    async function submit(session,id){
        const record=await read(id);need(record.atomicPreparation===true&&record.status==='READY_FOR_SUBMISSION','Operation not ready');
        await allowed(session,record,'submit');
        // Store owns signature re-verification, atomic submission claim and ambiguous result recovery.
        const result=await store.submit(id,{provider,async preflight(candidate){
            need(isDeepStrictEqual(candidate,record),'Operation changed');
            await allowed(session,candidate,'submit');
            if(workflows.checkApplicationOperation(candidate)!==true||await checkPrepared(structuredClone(candidate))!==true||await preflight(structuredClone(candidate))!==true)return false;
            await allowed(session,candidate,'submit');
            return workflows.checkApplicationOperation(candidate)===true&&isDeepStrictEqual(await read(id),candidate);
        }});
        return {operationId:id,status:result.status,transactionId:result.expectedTxId};
    }
    async function reconcile(session,id){
        const record=await read(id);await allowed(session,record,'reconcile');
        const result=await workflows.reconcileOperation(id,{observeTransaction,minimumConfirmations});
        return {operationId:id,status:result.status,transactionId:result.expectedTxId};
    }
    return Object.freeze({prepare,submit,reconcile});
}
