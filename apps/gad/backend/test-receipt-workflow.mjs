import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createReceiptWorkflow
} from "./blockchain/receipt-workflow.mjs";

const gadKey = "11".repeat(28);
const policeKey = "22".repeat(28);
const officer = "33".repeat(28);
const commitment = "44".repeat(32);
const policyId = "55".repeat(28);
const assetName = "66".repeat(32);
const assetUnit = policyId + assetName;
const txId = "77".repeat(32);

const deployment = {
    network: "preprod",

    institutions: [
        {
            id: "gad",
            institution: { treasury: gadKey }
        },
        {
            id: "police-b",
            institution: { treasury: policeKey }
        }
    ],

    evidence: {
        policyId,
        address: "addr_test1fixture"
    }
};

async function fixture(t) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const transactions =
        createSqliteTransactions(db);

    const receipts = createReceiptWorkflow({
        db,
        deployment
    });

    await transactions.createDraft({
        operationId: "OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "TR-001"
    });

    receipts.registerVerifiedTransfer({
        transferId: "TR-001",
        assetUnit
    });

    function request() {
        return receipts.requestAcceptance({
            transferId: "TR-001",
            operationId: "OP-001",
            officerKeyHash: officer,
            eventCommitment: commitment
        });
    }

    const datum = {
        assetName,
        custodian: gadKey,
        pendingRecipient: null,
        assignedExaminer: null,
        eventCommitment: commitment,
        version: "3"
    };

    // Synthetic database fixture only.
    // Actual confirmation is tested separately
    // in the transaction reconciliation tests.

    const record = {
        operationId: "OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "TR-001",
        status: "CONFIRMED",
        atomicPreparation: true,
        expectedTxId: txId,
        submittedTxId: txId,

        signerRoles: {
            initiator: officer,
            treasury: gadKey
        },

        previousState: {
            custodian: policeKey,
            pendingRecipient: gadKey,
            version: "2"
        },

        expectedState: {
            address: deployment.evidence.address,
            assetUnit,
            datum
        },

        confirmedOutput: {
            outputReference: {
                transactionId: txId,
                outputIndex: 0
            },
            datum: structuredClone(datum)
        }
    };

    function save() {
        db.prepare(`
            UPDATE gad_cardano_operations
            SET status = ?, record = ?
            WHERE operation_id = ?
        `).run(
            record.status,
            JSON.stringify(record),
            record.operationId
        );
    }

    return {
        db, transactions, receipts, record, request, save
    };
}

test("verified transfer awaits acceptance", async t => {
    const f = await fixture(t);

    assert.equal(
        f.receipts.get("TR-001").status,
        "AWAITING_ACCEPTANCE"
    );

    assert.equal(
        f.receipts.canAssignExaminer("TR-001"),
        false
    );
});

test("link acceptance request to matching draft", async t => {
    const f = await fixture(t);

    assert.equal(
        f.request().status,
        "ACCEPTANCE_PENDING"
    );

    assert.throws(
        () => f.request(),
        /not awaiting acceptance/
    );
});

test("reject acceptance draft for another transfer", async t => {
    const f = await fixture(t);

    assert.throws(
        () => f.receipts.requestAcceptance({
            transferId: "TR-001",
            operationId: "UNKNOWN",
            officerKeyHash: officer,
            eventCommitment: commitment
        }),
        /Matching acceptance draft required/
    );
});

test("match application operation to receipt commitment", async t => {
    const f = await fixture(t);
    f.request();

    assert.equal(
        f.receipts.checkApplicationOperation(f.record),
        true
    );

    f.record.expectedState.datum.eventCommitment =
        "99".repeat(32);

    assert.equal(
        f.receipts.checkApplicationOperation(f.record),
        false
    );
});

test("reject receipt linked to different Evidence NFT", async t => {
    const f = await fixture(t);
    f.request();

    f.record.expectedState.assetUnit =
        policyId + "99".repeat(32);

    assert.equal(
        f.receipts.checkApplicationOperation(f.record),
        false
    );
});

test("do not accept evidence merely after submission", async t => {
    const f = await fixture(t);
    f.request();

    f.record.status = "SUBMITTED";
    f.save();

    assert.throws(
        () => f.receipts.applyConfirmedAcceptance("OP-001"),
        /Verified blockchain confirmation required/
    );

    assert.equal(
        f.receipts.get("TR-001").status,
        "ACCEPTANCE_PENDING"
    );
});

test("apply verified receipt but wait for finalization", async t => {
    const f = await fixture(t);
    f.request();
    f.save();

    const result =
        f.receipts.applyConfirmedAcceptance("OP-001");

    assert.equal(result.status, "ACCEPTED");

    assert.equal(
        result.receipt.transactionId,
        txId
    );

    assert.equal(
        f.receipts.checkApplicationApplied(f.record),
        true
    );

    assert.equal(
        f.receipts.canAssignExaminer("TR-001"),
        false
    );
});

test("allow examiner assignment after receipt finalization", async t => {
    const f = await fixture(t);
    f.request();
    f.save();

    f.receipts.applyConfirmedAcceptance("OP-001");

    f.record.status = "APPLIED";
    f.save();

    assert.equal(
        f.receipts.canAssignExaminer("TR-001"),
        true
    );
});

test("receipt reconciliation is idempotent", async t => {
    const f = await fixture(t);
    f.request();
    f.save();

    assert.deepEqual(
        f.receipts.applyConfirmedAcceptance("OP-001"),
        f.receipts.applyConfirmedAcceptance("OP-001")
    );
});

test("reject mismatched confirmed transaction output", async t => {
    const f = await fixture(t);
    f.request();

    f.record.confirmedOutput.datum.custodian =
        policeKey;

    f.save();

    assert.throws(
        () => f.receipts.applyConfirmedAcceptance("OP-001"),
        /Verified blockchain confirmation required/
    );
});

import {
    createExaminationWorkflow
} from "./blockchain/examination-workflow.mjs";

const examinerKey = "81".repeat(28);
const assignmentCommitment = "82".repeat(32);
const reportEventCommitment = "83".repeat(32);
const reportCommitment = "84".repeat(32);

async function examinationFixture(
    t,
    { finalizeReceipt = true } = {}
) {
    const f = await fixture(t);

    const examinations = createExaminationWorkflow({
        db: f.db,
        deployment,
        receipts: f.receipts
    });

    f.request();

    Object.assign(f.record.expectedState.datum, {
        caseLinkCommitment: "91".repeat(32),
        evidenceCommitment: "92".repeat(32),
        reportCommitment: null
    });

    f.record.confirmedOutput.datum =
        structuredClone(f.record.expectedState.datum);

    f.save();

    f.receipts.applyConfirmedAcceptance("OP-001");

    if (finalizeReceipt) {
        f.record.status = "APPLIED";
        f.save();
    }

    await f.transactions.createDraft({
        operationId: "OP-ASSIGN",
        subjectId: "TR-001",
        operationType: "ASSIGN_EXAMINER"
    });

    const assignmentRequest = {
        transferId: "TR-001",
        operationId: "OP-ASSIGN",
        officerKeyHash: officer,
        examinerKeyHash: examinerKey,
        eventCommitment: assignmentCommitment
    };

    const reportRequest = {
        transferId: "TR-001",
        operationId: "OP-REPORT",
        examinerKeyHash: examinerKey,
        eventCommitment: reportEventCommitment,
        reportCommitment
    };

    function makeRecord({
        operationId,
        type,
        previous,
        initiator,
        changes,
        hash
    }) {
        const previousState =
            structuredClone(
                previous.confirmedOutput.datum
            );

        const datum = {
            ...previousState,
            ...changes,

            version: String(
                BigInt(previousState.version) + 1n
            )
        };

        return {
            operationId,
            operationType: type,
            subjectId: "TR-001",
            status: "CONFIRMED",
            atomicPreparation: true,
            expectedTxId: hash,
            submittedTxId: hash,

            signerRoles: {
                initiator,
                treasury: gadKey
            },

            reservationEntries: [{
                purpose: "evidence-state",

                reference:
                    previous.confirmedOutput.outputReference
            }],

            previousState,

            expectedState: {
                address: deployment.evidence.address,
                assetUnit,
                datum
            },

            confirmedOutput: {
                outputReference: {
                    transactionId: hash,
                    outputIndex: 0
                },

                datum: structuredClone(datum)
            }
        };
    }

    function saveOperation(record) {
        f.db.prepare(`
            UPDATE gad_cardano_operations
            SET status = ?, record = ?
            WHERE operation_id = ?
        `).run(
            record.status,
            JSON.stringify(record),
            record.operationId
        );
    }

    const assignment = makeRecord({
        operationId: "OP-ASSIGN",
        type: "ASSIGN_EXAMINER",
        previous: f.record,
        initiator: officer,

        changes: {
            assignedExaminer: examinerKey,
            eventCommitment: assignmentCommitment
        },

        hash: "85".repeat(32)
    });

    function requestAssignment() {
        return examinations.requestAssignment(
            assignmentRequest
        );
    }

    function finalizeAssignment() {
        requestAssignment();
        saveOperation(assignment);

        examinations.applyConfirmed("OP-ASSIGN");

        assignment.status = "APPLIED";
        saveOperation(assignment);
    }

    function start() {
        return examinations.startExamination({
            transferId: "TR-001",
            examinerKeyHash: examinerKey
        });
    }

    function complete() {
        return examinations.completeExamination({
            transferId: "TR-001",
            examinerKeyHash: examinerKey
        });
    }

    async function prepareReport() {
        finalizeAssignment();

        start();
        complete();

        await f.transactions.createDraft({
            operationId: "OP-REPORT",
            subjectId: "TR-001",
            operationType: "RECORD_REPORT"
        });

        examinations.requestReport(reportRequest);

        return makeRecord({
            operationId: "OP-REPORT",
            type: "RECORD_REPORT",
            previous: assignment,
            initiator: examinerKey,

            changes: {
                reportCommitment,
                eventCommitment: reportEventCommitment
            },

            hash: "86".repeat(32)
        });
    }

    return {
        ...f,
        examinations,
        assignment,
        assignmentRequest,
        reportRequest,
        requestAssignment,
        saveOperation,
        finalizeAssignment,
        start,
        complete,
        prepareReport
    };
}

test("block assignment before receipt finalization", async t => {
    const f = await examinationFixture(t, {
        finalizeReceipt: false
    });

    assert.throws(
        () => f.requestAssignment(),
        /Finalized evidence receipt required/
    );
});

test("create pending examiner assignment", async t => {
    const f = await examinationFixture(t);

    assert.equal(
        f.requestAssignment().status,
        "ASSIGNMENT_PENDING"
    );
});

test("prevent duplicate examiner assignment", async t => {
    const f = await examinationFixture(t);

    f.requestAssignment();

    assert.throws(
        () => f.requestAssignment(),
        /assignment already exists/
    );
});

test("reject incorrect previous Evidence input", async t => {
    const f = await examinationFixture(t);

    f.requestAssignment();

    f.assignment.reservationEntries[0].reference = {
        transactionId: "ff".repeat(32),
        outputIndex: 0
    };

    assert.equal(
        f.examinations.checkApplicationOperation(
            f.assignment
        ),
        false
    );
});

test("reject changed immutable Evidence commitment", async t => {
    const f = await examinationFixture(t);

    f.requestAssignment();

    f.assignment.expectedState.datum.evidenceCommitment =
        "ff".repeat(32);

    assert.equal(
        f.examinations.checkApplicationOperation(
            f.assignment
        ),
        false
    );
});

test("block examination before assignment is finalized", async t => {
    const f = await examinationFixture(t);

    f.requestAssignment();
    f.saveOperation(f.assignment);

    f.examinations.applyConfirmed("OP-ASSIGN");

    assert.throws(
        () => f.start(),
        /Finalized assignment/
    );
});

test("only confirmed assigned examiner can start", async t => {
    const f = await examinationFixture(t);

    f.finalizeAssignment();

    assert.equal(
        f.examinations.canStartExamination(
            "TR-001",
            officer
        ),
        false
    );

    assert.equal(
        f.start().status,
        "EXAMINATION_IN_PROGRESS"
    );
});

test("block report before examination completion", async t => {
    const f = await examinationFixture(t);

    f.finalizeAssignment();
    f.start();

    assert.throws(
        () => f.examinations.requestReport(
            f.reportRequest
        ),
        /Completed examination/
    );
});

test("record completed examination", async t => {
    const f = await examinationFixture(t);

    f.finalizeAssignment();
    f.start();

    assert.equal(
        f.complete().status,
        "EXAMINATION_COMPLETED"
    );
});

test("match report commitment to assigned examiner", async t => {
    const f = await examinationFixture(t);

    const report = await f.prepareReport();

    assert.equal(
        f.examinations.checkApplicationOperation(report),
        true
    );

    report.signerRoles.initiator = officer;

    assert.equal(
        f.examinations.checkApplicationOperation(report),
        false
    );
});

test("reject unexpected report commitment", async t => {
    const f = await examinationFixture(t);

    const report = await f.prepareReport();

    report.expectedState.datum.reportCommitment =
        "ff".repeat(32);

    assert.equal(
        f.examinations.checkApplicationOperation(report),
        false
    );
});

test("permit report issuance only after finalization", async t => {
    const f = await examinationFixture(t);

    const report = await f.prepareReport();

    f.saveOperation(report);

    assert.equal(
        f.examinations.applyConfirmed("OP-REPORT").status,
        "REPORT_RECORDED"
    );

    assert.equal(
        f.examinations.canIssueReport("TR-001"),
        false
    );

    report.status = "APPLIED";
    f.saveOperation(report);

    assert.equal(
        f.examinations.canIssueReport("TR-001"),
        true
    );
});


import { createWorkspaceApi } from "./blockchain/workspace-api.mjs";
import { createCardanoApi } from "./blockchain/cardano-api.mjs";

async function workspaceFixture(t) {
    const f = await examinationFixture(t);
    const people = [
        {userId:"EXAM-01",role:"examiner",paymentKeyHash:examinerKey},
        {userId:"EXAM-02",role:"examiner",paymentKeyHash:"a1".repeat(28)},
        {userId:"OFFICER-01",role:"officer",paymentKeyHash:officer},
        {userId:"ADMIN-01",role:"admin",paymentKeyHash:"a2".repeat(28)},
        {userId:"TREASURER-01",role:"treasurer",paymentKeyHash:"a3".repeat(28)},
        {userId:"SUPERVISOR-01",role:"supervisor",paymentKeyHash:"a4".repeat(28)}
    ];
    f.db.exec("CREATE TABLE gad_cardano_accounts(user_id TEXT PRIMARY KEY, role TEXT, active INTEGER)");
    const insert=f.db.prepare("INSERT INTO gad_cardano_accounts VALUES (?,?,1)");
    for(const person of people) insert.run(person.userId,person.role);
    const session = userId => ({userId,sessionId:"session-"+userId});
    const walletAuthorization={issue:async()=>{},verify:async()=>{},requireVerified:async s=>{
        const person=people.find(p=>p.userId===s.userId);
        if(!person)throw new Error("Unknown session");return person;
    }};
    const workspaceApi=createWorkspaceApi({db:f.db,walletAuthorization,receipts:f.receipts,examinations:f.examinations,
        bindings:people,registryWorkflow:{current:()=>null}});
    return {...f,workspaceApi,session,walletAuthorization};
}

test("Workspace hides another examiner's assigned records",async t=>{
    const f=await workspaceFixture(t);f.finalizeAssignment();
    const mine=await f.workspaceApi.getWorkspace(f.session("EXAM-01"));
    assert.equal(mine.examinations.length,1);assert.equal(mine.examinations[0].canStart,true);
    assert.equal(mine.examinations[0].reportRelease,"BLOCKED_MIDNIGHT_UNAVAILABLE");
    assert.deepEqual((await f.workspaceApi.getWorkspace(f.session("EXAM-02"))).examinations,[]);
});
test("Workspace exposes receipt metadata only to officer and account metadata to admin",async t=>{
    const f=await workspaceFixture(t);
    const a=await f.workspaceApi.getWorkspace(f.session("ADMIN-01"));assert.equal(a.accounts.length,6);assert.equal(a.transfers.length,0);
    const o=await f.workspaceApi.getWorkspace(f.session("OFFICER-01"));assert.equal(o.transfers.length,1);assert.equal(o.accounts.length,0);
    const treasury=await f.workspaceApi.getWorkspace(f.session("TREASURER-01"));assert.equal(treasury.transfers.length,0);assert.equal(treasury.examinations.length,0);
    assert.equal((await f.workspaceApi.getWorkspace(f.session("SUPERVISOR-01"))).registry.status,"NOT_ACTIVE_FINALIZED_SUPERVISOR");
});
test("Workspace enforces finalized assignment and assigned examiner for real examination actions",async t=>{
    const f=await workspaceFixture(t);f.requestAssignment();
    await assert.rejects(f.workspaceApi.changeExamination(f.session("EXAM-01"),"TR-001","start"),{status:409});
    f.saveOperation(f.assignment);f.examinations.applyConfirmed("OP-ASSIGN");f.assignment.status="APPLIED";f.saveOperation(f.assignment);
    await assert.rejects(f.workspaceApi.changeExamination(f.session("EXAM-02"),"TR-001","start"),{status:404});
    await assert.rejects(f.workspaceApi.changeExamination(f.session("OFFICER-01"),"TR-001","start"),{status:403});
    assert.equal((await f.workspaceApi.changeExamination(f.session("EXAM-01"),"TR-001","start")).status,"EXAMINATION_IN_PROGRESS");
    assert.equal((await f.workspaceApi.changeExamination(f.session("EXAM-01"),"TR-001","complete")).status,"EXAMINATION_COMPLETED");
    await assert.rejects(f.workspaceApi.changeExamination(f.session("EXAM-01"),"TR-001","complete"),{status:409});
});
test("Workspace rejects inactive accounts",async t=>{
    const f=await workspaceFixture(t);f.db.prepare("UPDATE gad_cardano_accounts SET active=0 WHERE user_id=?").run("EXAM-01");
    await assert.rejects(f.workspaceApi.getWorkspace(f.session("EXAM-01")),{status:403});
});
test("Workspace HTTP authenticates and rejects cross-origin or client-selected identity",async t=>{
    const f=await workspaceFixture(t);f.finalizeAssignment();
    const origin="http://localhost:5173";
    const app=createCardanoApi({walletAuthorization:f.walletAuthorization,workspaceApi:f.workspaceApi,allowedOrigin:origin,
        authenticate:async req=>req.headers.cookie==="test=examiner"?f.session("EXAM-01"):null});
    await new Promise(resolve=>app.server.listen(0,"127.0.0.1",resolve));t.after(()=>app.close());
    const base="http://127.0.0.1:"+app.server.address().port+"/api/v1/cardano";
    const headers={Cookie:"test=examiner",Origin:origin,"Content-Type":"application/json"};
    assert.equal((await fetch(base+"/workspace")).status,401);
    const response=await fetch(base+"/workspace",{headers});assert.equal(response.status,200);assert.equal((await response.json()).examinations.length,1);
    const path=base+"/examinations/TR-001/start";
    assert.equal((await fetch(path,{method:"POST",headers:{...headers,Origin:"http://example.invalid"},body:"{}"})).status,403);
    assert.equal((await fetch(path,{method:"POST",headers,body:JSON.stringify({examinerKeyHash:"fake"})})).status,400);
    assert.equal((await fetch(path,{method:"POST",headers,body:"{}"})).status,200);
});


import {createConfidentialRecords,reportCommitment as privateReportCommitment,decodeReportPdf} from "./blockchain/confidential-records.mjs";
import {createConfidentialApi} from "./blockchain/confidential-api.mjs";
import {randomBytes as privateRandomBytes} from "node:crypto";
const privatePdf=Buffer.from("%PDF-1.4\nPrivate report fixture\n%%EOF\n").toString("base64");
async function confidentialFixture(t,{finalized=false}={}){
    const f=await workspaceFixture(t);
    const key=privateRandomBytes(32),records=createConfidentialRecords({db:f.db,key});
    // In this fixture only, simulate the verified local Registry view for authorization tests.
    let activeSupervisor="a4".repeat(28);
    const registryWorkflow={current:()=>({datum:{supervisor:activeSupervisor}})};
    const api=createConfidentialApi({db:f.db,records,requireIdentity:f.workspaceApi.requireIdentity,receipts:f.receipts,examinations:f.examinations,registryWorkflow});
    if(finalized)f.finalizeAssignment();
    const officerSession=f.session("OFFICER-01"),examinerSession=f.session("EXAM-01"),supervisorSession=f.session("SUPERVISOR-01");
    const change=(session,action,input)=>api.change(session,"TR-001",action,input);
    const complete=async()=>{await f.workspaceApi.changeExamination(examinerSession,"TR-001","start");await change(examinerSession,"findings",{expectedVersion:0,notes:"Private finding"});await f.workspaceApi.changeExamination(examinerSession,"TR-001","complete");};
    return {...f,api,records,key,officerSession,examinerSession,supervisorSession,change,complete,revokeSupervisor:()=>{activeSupervisor="fe".repeat(28)}};
}
test("Private records encrypted, authenticated, versioned and not readable with wrong key",async t=>{
    const f=await confidentialFixture(t);
    // Fixture examinationFixture already linked receipt; use separate verified receipt for inspection.
    f.receipts.registerVerifiedTransfer({transferId:"TR-PRIVATE",assetUnit:policyId+"fe".repeat(32)});
    const input={expectedVersion:0,sealNumber:"SECRET-SEAL",condition:"INTACT",notes:"Private inspection"};
    const result=await f.api.change(f.officerSession,"TR-PRIVATE","inspection",input);
    assert.equal(result.inspection.sealNumber,"SECRET-SEAL");
    const row=f.db.prepare("SELECT * FROM gad_confidential_records WHERE transfer_id='TR-PRIVATE'").get();
    assert.equal(Buffer.from(row.ciphertext).includes(Buffer.from("SECRET-SEAL")),false);
    assert.throws(()=>createConfidentialRecords({db:f.db,key:privateRandomBytes(32)}).latest("TR-PRIVATE","inspection"));
    await assert.rejects(f.api.change(f.officerSession,"TR-PRIVATE","inspection",input),{status:409});
    const next=await f.api.change(f.officerSession,"TR-PRIVATE","inspection",{...input,expectedVersion:1,condition:"DAMAGED"});
    assert.equal(next.inspection.version,2);assert.equal(f.records.get("TR-PRIVATE","inspection",1).condition,"INTACT");
});
test("Manual rejection is atomic, private, and prevents subsequent acceptance",async t=>{
    const f=await confidentialFixture(t);
    f.receipts.registerVerifiedTransfer({transferId:"TR-REJECT",assetUnit:policyId+"fd".repeat(32)});
    const result=await f.api.change(f.officerSession,"TR-REJECT","reject",{reason:"Confidential damage"});
    assert.equal(result.receiptStatus,"REJECTED");assert.equal(f.receipts.get("TR-REJECT").operationId,null);
    assert.equal(JSON.stringify(f.receipts.get("TR-REJECT")).includes("Confidential damage"),false);
    assert.equal(f.records.latest("TR-REJECT","rejection").reason,"Confidential damage");
    await assert.rejects(f.api.change(f.officerSession,"TR-REJECT","reject",{reason:"Other"}),{status:409});
    // Underlying canonical receipt service rejects the state even if a draft exists.
    await f.transactions.createDraft({operationId:"OP-REJECT-ACCEPT",operationType:"ACCEPT_EVIDENCE",subjectId:"TR-REJECT"});
    assert.throws(()=>f.receipts.requestAcceptance({transferId:"TR-REJECT",operationId:"OP-REJECT-ACCEPT",officerKeyHash:officer,eventCommitment:"99".repeat(32)}),/not awaiting acceptance/);
});
test("Findings and PDF accessible only to finalized assigned Examiner and current Supervisor",async t=>{
    const f=await confidentialFixture(t,{finalized:true});
    await assert.rejects(f.change(f.examinerSession,"report",{expectedVersion:0,pdfBase64:privatePdf}),{status:409});
    await f.complete();
    const result=await f.change(f.examinerSession,"report",{expectedVersion:0,pdfBase64:privatePdf});
    assert.equal(result.report.version,1);assert.equal(result.report.status,"AWAITING_REVIEW");assert.equal(Object.hasOwn(result.report,"pdfBase64"),false);
    await assert.rejects(f.api.getPdf(f.session("EXAM-02"),"TR-001",1),{status:404});
    await assert.rejects(f.api.getPdf(f.officerSession,"TR-001",1),{status:403});
    await assert.rejects(f.api.get(f.session("TREASURER-01"),"TR-001"),{status:403});
    assert.equal((await f.api.getPdf(f.supervisorSession,"TR-001",1)).pdfBase64,privatePdf);
    f.revokeSupervisor();await assert.rejects(f.api.getPdf(f.supervisorSession,"TR-001",1),{status:404});
});
test("Corrections create new report versions and old approval cannot apply",async t=>{
    const f=await confidentialFixture(t,{finalized:true});await f.complete();
    const first=(await f.change(f.examinerSession,"report",{expectedVersion:0,pdfBase64:privatePdf})).report;
    const review={expectedVersion:0,reportVersion:first.version,reportCommitment:first.commitment,decision:"return",comment:"Correct report"};
    await assert.rejects(f.change(f.examinerSession,"review",review),{status:403});
    await f.change(f.supervisorSession,"review",review);
    const second=(await f.change(f.examinerSession,"report",{expectedVersion:1,pdfBase64:privatePdf})).report;
    assert.equal(second.version,2);assert.notEqual(second.commitment,first.commitment);
    await assert.rejects(f.change(f.supervisorSession,"review",{...review,expectedVersion:1,decision:"approve"}),{status:409});
    await f.change(f.supervisorSession,"review",{expectedVersion:1,reportVersion:2,reportCommitment:second.commitment,decision:"approve",comment:""});
    assert.equal(f.api.approvedReport("TR-001").reportCommitment,second.commitment);
    await assert.rejects(f.change(f.examinerSession,"report",{expectedVersion:2,pdfBase64:privatePdf}),{status:409});
    f.revokeSupervisor();assert.equal(f.api.approvedReport("TR-001"),null);
});
test("Private HTTP routes require authorization and cannot issue a report",async t=>{
    const f=await confidentialFixture(t,{finalized:true});const origin="http://localhost:5173";
    const app=createCardanoApi({walletAuthorization:f.walletAuthorization,confidentialApi:f.api,allowedOrigin:origin,authenticate:async req=>req.headers.cookie==="test=examiner"?f.examinerSession:null});
    await new Promise(resolve=>app.server.listen(0,"127.0.0.1",resolve));t.after(()=>app.close());
    const base="http://127.0.0.1:"+app.server.address().port+"/api/v1/cardano/confidential/TR-001";
    const headers={Cookie:"test=examiner",Origin:origin,"Content-Type":"application/json"};
    assert.equal((await fetch(base)).status,401);
    assert.equal((await fetch(base,{headers})).status,200);
    assert.equal((await fetch(base+"/findings",{method:"POST",headers:{...headers,Origin:"http://example.invalid"},body:"{}"})).status,403);
    assert.equal((await fetch(base+"/issue",{method:"POST",headers,body:"{}"})).status,404);
});
test("PDF envelope and report commitment reject invalid inputs",()=>{
    assert.throws(()=>decodeReportPdf("not a PDF"));assert.throws(()=>decodeReportPdf(Buffer.from("%PDF-1.4\nmissing ending").toString("base64")));
    const salt=Buffer.alloc(32),pdf=decodeReportPdf(privatePdf);
    assert.notEqual(privateReportCommitment("TR-001",1,pdf,salt),privateReportCommitment("TR-001",2,pdf,salt));
});


import {createEvidenceDraftApi} from "./blockchain/evidence-draft-api.mjs";
import {createVerifiedIngress} from "./blockchain/verified-ingress.mjs";
import {createHash as bridgeHash} from "node:crypto";
function bridge(f){return createEvidenceDraftApi({db:f.db,records:f.records,receipts:f.receipts,examinations:f.examinations,transactions:f.transactions,confidentialApi:f.api,requireIdentity:f.workspaceApi.requireIdentity,bindings:[{userId:"EXAM-01",role:"examiner",paymentKeyHash:examinerKey}]});}
function ingress(f,verify=async()=>true){return createVerifiedIngress({db:f.db,records:f.records,receipts:f.receipts,authenticateSender:async s=>s==="authenticated"?"police-b":null,verifyLedger:verify});}
function incoming(){const bytes=Buffer.from("fixture attachment");return {transferId:"TR-BRIDGE",assetUnit:policyId+"ac".repeat(32),expectedSeal:"SEAL-BRIDGE",evidenceRef:{transactionId:"ae".repeat(32),outputIndex:0},attachments:[{id:"DOC-1",sha256:bridgeHash("sha256").update(bytes).digest("hex"),base64:bytes.toString("base64")}]};}
const inspectionInput={expectedVersion:0,sealNumber:"SEAL-BRIDGE",condition:"INTACT",notes:"Private fixture"};
test("Trusted ingress verifies authentication, attachment bytes and current ledger",async t=>{
    const f=await confidentialFixture(t),input=incoming();
    await assert.rejects(ingress(f).receive("bad",input),/authentication/);
    await assert.rejects(ingress(f,async()=>false).receive("authenticated",input),/verification/);
    await assert.rejects(ingress(f).receive("authenticated",{...input,attachments:[{...input.attachments[0],sha256:"00".repeat(32)}]}),/integrity/);
    assert.equal(f.receipts.get(input.transferId),null);
    await ingress(f).receive("authenticated",input);await ingress(f).receive("authenticated",input);
    assert.equal(f.receipts.get(input.transferId).status,"AWAITING_ACCEPTANCE");
    await assert.rejects(ingress(f).receive("authenticated",{...input,expectedSeal:"DIFFERENT"}),/Conflicting/);
});
test("Acceptance draft derives its commitment from matching verified encrypted inspection",async t=>{
    const f=await confidentialFixture(t),input=incoming(),api=bridge(f);
    await ingress(f).receive("authenticated",input);
    await assert.rejects(api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1}),{status:409});
    await f.api.change(f.officerSession,input.transferId,"inspection",inspectionInput);
    assert.equal((await api.get(f.officerSession,input.transferId)).canAccept,true);
    await assert.rejects(api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1,eventCommitment:"00".repeat(32)}),{status:400});
    const result=await api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1});
    assert.equal(result.status,"DRAFT");assert.equal(f.receipts.get(input.transferId).status,"ACCEPTANCE_PENDING");
    assert.equal((await api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1})).operationId,result.operationId);
    assert.equal(f.receipts.get(input.transferId).eventCommitment.length,64);
});
test("Mismatched or rejected inspection cannot create acceptance draft",async t=>{
    const f=await confidentialFixture(t),input=incoming(),api=bridge(f);await ingress(f).receive("authenticated",input);
    await f.api.change(f.officerSession,input.transferId,"inspection",{...inspectionInput,sealNumber:"WRONG"});
    await assert.rejects(api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1}),{status:409});
    await f.api.change(f.officerSession,input.transferId,"reject",{reason:"Wrong seal"});
    await assert.rejects(api.create(f.officerSession,input.transferId,"accept",{inspectionVersion:1}),{status:409});
    assert.equal(f.receipts.get(input.transferId).operationId,null);
});
test("Officer draft assigns an active Examiner only after finalized receipt",async t=>{
    const f=await confidentialFixture(t),api=bridge(f);
    await assert.rejects(api.create(f.officerSession,"TR-001","assign",{examinerUserId:"UNKNOWN"}),{status:409});
    const result=await api.create(f.officerSession,"TR-001","assign",{examinerUserId:"EXAM-01"});
    assert.equal(result.status,"DRAFT");assert.equal(f.examinations.get("TR-001").assignment.examinerKeyHash,examinerKey);
});
test("Report draft uses exact approved version, not a client-selected commitment",async t=>{
    const f=await confidentialFixture(t,{finalized:true}),api=bridge(f);await f.complete();
    const report=(await f.change(f.examinerSession,"report",{expectedVersion:0,pdfBase64:privatePdf})).report;
    await assert.rejects(api.create(f.examinerSession,"TR-001","report",{reportVersion:1}),{status:409});
    await f.change(f.supervisorSession,"review",{expectedVersion:0,reportVersion:1,reportCommitment:report.commitment,decision:"approve",comment:""});
    await assert.rejects(api.create(f.session("EXAM-02"),"TR-001","report",{reportVersion:1}),{status:404});
    const result=await api.create(f.examinerSession,"TR-001","report",{reportVersion:1});
    assert.equal(result.status,"DRAFT");assert.equal(f.examinations.get("TR-001").report.reportCommitment,report.commitment);
    f.revokeSupervisor();await assert.rejects(api.create(f.examinerSession,"TR-001","report",{reportVersion:1}),{status:409});
});
test("Draft HTTP routes enforce authenticated identity, exact fields and origin",async t=>{
    const f=await confidentialFixture(t),api=bridge(f),input=incoming(),origin="http://localhost:5173";
    await ingress(f).receive("authenticated",input);await f.api.change(f.officerSession,input.transferId,"inspection",inspectionInput);
    const app=createCardanoApi({walletAuthorization:f.walletAuthorization,evidenceDraftApi:api,allowedOrigin:origin,authenticate:async req=>req.headers.cookie==="test=officer"?f.officerSession:null});
    await new Promise(resolve=>app.server.listen(0,"127.0.0.1",resolve));t.after(()=>app.close());
    const base="http://127.0.0.1:"+app.server.address().port+"/api/v1/cardano/drafts/"+input.transferId;
    const headers={Cookie:"test=officer",Origin:origin,"Content-Type":"application/json"};
    assert.equal((await fetch(base)).status,401);assert.equal((await fetch(base,{headers})).status,200);
    const post=(body,override={})=>fetch(base+"/accept",{method:"POST",headers:{...headers,...override},body:JSON.stringify(body)});
    assert.equal((await post({inspectionVersion:1},{Origin:"http://example.invalid"})).status,403);
    assert.equal((await post({inspectionVersion:1,officerKeyHash:officer})).status,400);
    assert.equal((await post({inspectionVersion:1})).status,200);
});
