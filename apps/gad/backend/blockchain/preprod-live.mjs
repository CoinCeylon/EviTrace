import {createCardanoAdapter} from './cardano.mjs'
import {createBlockfrostObserver} from './blockfrost-observer.mjs'
import {createOperationApi} from './operation-api.mjs'
import {fetchRegistryState} from './state.mjs'
import {createGadPreflight,verifyValidityInterval} from './preflight.mjs'
import {checkReviewLimits} from './review-policy.mjs'

const roles={ACCEPT_EVIDENCE:'officer',ASSIGN_EXAMINER:'officer',RECORD_REPORT:'examiner'}
function need(value){if(!value)throw Object.assign(Error('Preprod operation unavailable. Check wallet, approvals, funding and ledger status.'),{status:409})}
export function liveConfig(env){
    if(!env.GAD_ENABLE_PREPROD_OPERATIONS||env.GAD_ENABLE_PREPROD_OPERATIONS==='0')return null
    need(env.GAD_ENABLE_PREPROD_OPERATIONS==='1'&&env.GAD_RELEASE_POLICY==='CARDANO_ONLY'&&
        env.GAD_ENABLE_POLICE_B_TRANSPORT==='1'&&env.GAD_POLICE_B_PROTOCOL_APPROVED==='1'&&
        env.GAD_REPORT_COMMITMENT_APPROVED==='1'&&/^preprod[a-zA-Z0-9]+$/.test(env.BLOCKFROST_PROJECT_ID||''))
    const m=/^([a-f0-9]{64})#(0|[1-9][0-9]{0,4})$/.exec(env.GAD_COLLATERAL_REF||'')
    const minimumConfirmations=Number(env.GAD_MIN_CONFIRMATIONS||3)
    need(m&&Number.isSafeInteger(minimumConfirmations)&&minimumConfirmations>=2&&minimumConfirmations<=100)
    return {projectId:env.BLOCKFROST_PROJECT_ID,minimumConfirmations,collateralRef:{transactionId:m[1],outputIndex:Number(m[2])}}
}
export function canAct(g,r,action){
    if(!g||!r||!Object.hasOwn(roles,r.operationType))return false
    if(action==='prepare')return g.role===roles[r.operationType]&&['DRAFT','AWAITING_SIGNATURES'].includes(r.status)
    if(!r.atomicPreparation||!r.signerRoles)return false
    const treasury=g.role==='treasurer'&&g.paymentKeyHash===r.signerRoles.treasury
    if(action==='submit')return treasury&&r.status==='READY_FOR_SUBMISSION'
    return action==='reconcile'&&(treasury||g.role===roles[r.operationType]&&g.paymentKeyHash===r.signerRoles.initiator||
        g.role==='supervisor'&&g.paymentKeyHash===r.signerRoles.supervisor)
}
export function liveRuntime(p,config,send){
    const {deployment,transactions:store,workflows,runtime}=p
    const {projectId,minimumConfirmations,collateralRef}=config
    need(deployment.network==='preprod'&&p.confidentialApi)
    const adapter=createCardanoAdapter({projectId})
    const provider=adapter.provider
    const observer=createBlockfrostObserver({projectId})
    const treasuryAddress=p.treasuryAddress
    const identity=runtime.workspaceApi.requireIdentity
    const readRegistry=()=>fetchRegistryState(provider,deployment)
    async function readCurrentSlot(){
        const res=await fetch('https://cardano-preprod.blockfrost.io/api/v0/blocks/latest',{
            headers:{project_id:projectId},redirect:'error',signal:AbortSignal.timeout(15000)})
        need(res.ok)
        const {slot}=await res.json()
        need(Number.isSafeInteger(slot)&&slot>0)
        return slot
    }
    function eligible(r){
        if(!Object.hasOwn(roles,r.operationType)||!p.hasVerifiedPoliceBIngress(r.subjectId))return false
        if(r.operationType==='ACCEPT_EVIDENCE')return !!p.reviewedAcceptance(r.subjectId)
        if(r.operationType==='ASSIGN_EXAMINER')return p.checkActiveWallet('examiner',p.examinations.get(r.subjectId)?.assignment?.examinerKeyHash)
        const approved=p.confidentialApi.approvedReport(r.subjectId)
        return !!approved&&approved.reportCommitment===p.examinations.get(r.subjectId)?.report?.reportCommitment
    }
    const context=p.createContext({readReviewedAcceptance:p.reviewedAcceptance,
        checkPreparationPolicy:({draft})=>eligible(draft)})
    const funded=p.createFundedPreparationService({context,adapter,treasuryAddress,collateralRef,
        registryLockedLovelace:3000000n,readCurrentSlot,validitySlots:3600,minimumRemainingSlots:180})
    const preflight=createGadPreflight({provider,deployment,reservations:p.reservations,treasuryAddress,readCurrentSlot,
        minimumRemainingSlots:180,checkSignerAuthorization:({role,paymentKeyHash})=>p.checkActiveWallet(role,paymentKeyHash),
        checkApplicationOperation:r=>eligible(r)&&workflows.checkApplicationOperation(r)})
    async function checkPrepared(r){
        need(eligible(r)&&workflows.checkApplicationOperation(r)&&r.expectedState?.address===deployment.evidence.address)
        const review=await checkReviewLimits(r,{maxFeeLovelace:'2000000',treasuryAddress})
        const collateral=review.transactionBody.totalCollateral
        need(collateral!=null&&BigInt(collateral)>0n&&BigInt(collateral)<=3000000n)
        verifyValidityInterval(r.unsignedTx,await readCurrentSlot(),180)
        return true
    }
    const lifecycle=p.createLifecycle({prepareFunded:funded.prepare,provider,preflight,checkPrepared,
        authorize:async({session,record,action})=>canAct(await identity(session),record,action)&&
            (action==='reconcile'||eligible(record)),observeTransaction:observer.observeTransaction,
        minimumConfirmations,commitmentProtocolApproved:true})
    const operationApi=createOperationApi({store,walletAuthorization:runtime.walletAuthorization,
        listOperationIds:p.listOperationIds,frontendSigningEnabled:true,readRegistry,
        checkOperationAccess:({action,record})=>action==='read'?
            workflows.checkApplicationOperation(record)||workflows.checkApplicationApplied(record):
            eligible(record)&&workflows.checkApplicationOperation(record),
        checkSigningAllowed:async({record})=>{
            try{return await checkPrepared(record)}catch{return false}
        }})
    async function execute(session,id,action,txId){
        const grant=await identity(session)
        const record=await store.get(id)
        need(record?.operationId===id&&p.hasVerifiedPoliceBIngress(record.subjectId))
        if(action!=='prepare')need(txId===record.expectedTxId&&/^[a-f0-9]{64}$/.test(txId))
        if(action==='deliver'){
            need(send&&record.status==='APPLIED'&&workflows.checkApplicationApplied(record))
            const receipt=record.operationType==='ACCEPT_EVIDENCE'
            need((receipt&&grant.role==='officer'&&grant.paymentKeyHash===record.signerRoles.initiator)||
                (record.operationType==='RECORD_REPORT'&&grant.role==='supervisor'&&
                 grant.paymentKeyHash===record.signerRoles.supervisor&&p.registryWorkflow.current()?.datum.supervisor===grant.paymentKeyHash))
            return {status:await send(record.subjectId,receipt?'receipt':'report')}
        }
        need(canAct(grant,record,action))
        return lifecycle[action](session,id)
    }
    return {...runtime,operationApi,liveActions:{execute,delivery:!!send}}
}
