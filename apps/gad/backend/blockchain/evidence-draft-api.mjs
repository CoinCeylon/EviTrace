import {createHash} from "node:crypto";
function fail(status,message){throw Object.assign(new Error(message),{status});}
function requireThat(ok,status,message){if(!ok)fail(status,message);}
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function exact(x,keys){return x&&typeof x==="object"&&!Array.isArray(x)&&JSON.stringify(Object.keys(x).sort())===JSON.stringify([...keys].sort());}
const types={accept:"ACCEPT_EVIDENCE",assign:"ASSIGN_EXAMINER",report:"RECORD_REPORT"};
// Local draft linkage only. Existing transaction builder, signing and confirmation services remain separate.
export function createEvidenceDraftApi({db,records,receipts,examinations,transactions,confidentialApi,requireIdentity,bindings}={}){
    requireThat(db&&records&&receipts&&examinations&&transactions&&confidentialApi&&typeof requireIdentity==="function"&&Array.isArray(bindings),500,"Trusted draft dependencies required");
    function activeExaminers(){return bindings.filter(b=>b.role==="examiner"&&db.prepare("SELECT 1 FROM gad_cardano_accounts WHERE user_id=? AND role='examiner' AND active=1").get(b.userId));}
    function context(grant,transferId){
        requireThat(id(transferId),400,"Invalid transfer identity");
        const receipt=receipts.get(transferId),exam=examinations.get(transferId);
        requireThat(receipt,404,"Transfer unavailable");
        requireThat(grant.role==="officer"||(grant.role==="examiner"&&exam?.assignment?.examinerKeyHash===grant.paymentKeyHash),404,"Transfer unavailable");
        if(grant.role==="examiner"){
            const assignment=readDraft(exam.assignment.operationId);
            requireThat(assignment?.status==="APPLIED"&&examinations.checkApplicationApplied(assignment)===true,404,"Transfer unavailable");
        }
        return {receipt,exam};
    }
    function readDraft(operationId){const row=db.prepare("SELECT record FROM gad_cardano_operations WHERE operation_id=?").get(operationId);return row?JSON.parse(row.record):null;}
    function options(grant,transferId){
        const {receipt,exam}=context(grant,transferId),officer=grant.role==="officer";
        const inspection=officer?records.latest(transferId,"inspection"):null;
        const ingress=officer?records.latest(transferId,"ingress")?.envelope:null;
        const approved=!officer?confidentialApi.approvedReport(transferId):null;
        return {transferId,role:grant.role,expectedSeal:ingress?.expectedSeal??null,inspectionVersion:inspection?.version??null,
            canAccept:officer&&receipt.status==="AWAITING_ACCEPTANCE"&&!receipt.operationId&&ingress?.assetUnit===receipt.assetUnit&&inspection?.condition==="INTACT"&&inspection.sealNumber===ingress.expectedSeal&&inspection.paymentKeyHash===grant.paymentKeyHash,
            canAssign:officer&&receipts.canAssignExaminer(transferId)&&!exam,
            examiners:officer&&receipts.canAssignExaminer(transferId)&&!exam?activeExaminers().map(b=>({userId:b.userId})):[],
            canRecordReport:!officer&&exam?.status==="EXAMINATION_COMPLETED"&&!!approved,
            reportVersion:approved?.version??null,
            linked:{accept:receipt.operationId??null,assign:exam?.assignment?.operationId??null,report:exam?.report?.operationId??null},
            preparationEnabled:false};
    }
    async function get(session,transferId){return options(await requireIdentity(session),transferId);}
    function plan(grant,transferId,action,input){
        const {receipt,exam}=context(grant,transferId);
        requireThat(Object.hasOwn(types,action),400,"Unknown draft action");const type=types[action];
        const operationId="GAD-"+createHash("sha256").update(JSON.stringify([type,transferId])).digest("hex");
        let commitment,linked,link;
        if(action==="accept"){
            requireThat(grant.role==="officer",403,"Officer required");
            requireThat(exact(input,["inspectionVersion"])&&Number.isSafeInteger(input.inspectionVersion),400,"Exact inspection version required");
            const inspection=records.latest(transferId,"inspection"),ingress=records.latest(transferId,"ingress")?.envelope;
            requireThat(ingress?.assetUnit===receipt.assetUnit&&inspection?.version===input.inspectionVersion&&inspection.paymentKeyHash===grant.paymentKeyHash&&inspection.condition==="INTACT"&&inspection.sealNumber===ingress.expectedSeal,409,"Verified matching intact inspection required");
            commitment=records.commitEvent([type,transferId,receipt.assetUnit,ingress.evidenceRef,inspection]);
            linked=receipt.operationId?{operationId:receipt.operationId,initiator:receipt.officerKeyHash,eventCommitment:receipt.eventCommitment}:null;
            requireThat(linked||receipt.status==="AWAITING_ACCEPTANCE",409,"Receipt unavailable for acceptance");
            link=()=>receipts.requestAcceptance({transferId,operationId,officerKeyHash:grant.paymentKeyHash,eventCommitment:commitment});
        }else if(action==="assign"){
            requireThat(grant.role==="officer",403,"Officer required");
            requireThat(exact(input,["examinerUserId"])&&id(input.examinerUserId),400,"Approved Examiner account required");
            const target=activeExaminers().find(b=>b.userId===input.examinerUserId);
            requireThat(target&&receipts.canAssignExaminer(transferId),409,"Finalized receipt and active Examiner required");
            commitment=records.commitEvent([type,transferId,receipt.operationId,target.paymentKeyHash,grant.paymentKeyHash]);
            linked=exam?.assignment;
            link=()=>examinations.requestAssignment({transferId,operationId,officerKeyHash:grant.paymentKeyHash,examinerKeyHash:target.paymentKeyHash,eventCommitment:commitment});
        }else{
            requireThat(grant.role==="examiner",403,"Assigned Examiner required");
            requireThat(exact(input,["reportVersion"])&&Number.isSafeInteger(input.reportVersion),400,"Exact report version required");
            const approved=confidentialApi.approvedReport(transferId);
            requireThat(approved&&approved.version===input.reportVersion,409,"Current Supervisor approval required");
            commitment=records.commitEvent([type,transferId,approved,grant.paymentKeyHash]);
            linked=exam?.report;
            requireThat(linked||exam?.status==="EXAMINATION_COMPLETED",409,"Examination not complete");
            link=()=>examinations.requestReport({transferId,operationId,examinerKeyHash:grant.paymentKeyHash,eventCommitment:commitment,reportCommitment:approved.reportCommitment});
        }
        if(linked)requireThat(linked.operationId===operationId&&linked.initiator===grant.paymentKeyHash&&linked.eventCommitment===commitment,409,"A different operation is already linked");
        return {operationId,type,commitment,linked:!!linked,link};
    }
    async function create(session,transferId,action,input){
        const grant=await requireIdentity(session),first=plan(grant,transferId,action,input);
        if(!first.linked&&!readDraft(first.operationId))await transactions.createDraft({operationId:first.operationId,operationType:first.type,subjectId:transferId});
        // After any await, check the live identity and reconstruct all authorization and private data.
        const latest=await requireIdentity(session);
        requireThat(latest.userId===grant.userId&&latest.role===grant.role&&latest.paymentKeyHash===grant.paymentKeyHash,403,"Identity changed");
        const current=plan(latest,transferId,action,input),draft=readDraft(first.operationId);
        requireThat(current.commitment===first.commitment&&draft?.operationType===first.type&&draft.subjectId===transferId,409,"Request changed; reload");
        if(!current.linked){requireThat(draft.status==="DRAFT",409,"Operation not a draft");current.link();}
        return {operationId:first.operationId,operationType:first.type,status:readDraft(first.operationId).status,preparationEnabled:false};
    }
    return Object.freeze({get,create});
}
