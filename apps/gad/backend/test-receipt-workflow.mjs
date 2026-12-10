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
