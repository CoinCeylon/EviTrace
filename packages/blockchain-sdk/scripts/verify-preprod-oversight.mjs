import assert from "node:assert/strict";

import {
    createCardanoAuditClient,
    InstitutionKind,
} from "../dist/index.js";

import {
    deployment,
    assetUnit,
} from "./oversight-test-config.mjs";

import { createHash } from "node:crypto";

// Reconstruct original synthetic test commitments.

function commitment(label) {

    return createHash("sha256")
        .update(`evitrace-preprod-e2e:${label}`)
        .digest("hex");
}


const projectId = process.env.BLOCKFROST_PROJECT_ID;

if (!projectId) {
    throw new Error(
        "BLOCKFROST_PROJECT_ID is required"
    );
}


const auditor = createCardanoAuditClient({
    projectId,
    deployment,
    minimumConfirmations: 1,
});


const gad = deployment.institutions.find(
    item =>
        item.institution.kind ===
        InstitutionKind.GovernmentAnalyst
);

assert.ok(gad, "GAD institution is required");


// JSON output with bigint support.

function print(value) {

    console.log(
        JSON.stringify(
            value,
            (_, item) =>
                typeof item === "bigint"
                    ? item.toString()
                    : item,
            2
        )
    );
}


let passed = 0;
let failed = 0;
let skipped = 0;


async function check(name, action) {

    console.log(`\n===== ${name} =====`);

    try {

        await action();

        passed++;

        console.log("PASS");

    } catch (error) {

        failed++;

        console.error(
            "FAIL:",
            error.message
        );
    }
}


function skip(name, reason) {

    skipped++;

    console.log(`\n===== ${name} =====`);
    console.log("SKIPPED:", reason);
}


let evidence;
let history;


// L01: Current evidence state.

await check("L01: Current evidence state", async () => {

    evidence = await auditor.getEvidence(assetUnit);

    assert.equal(evidence.assetUnit, assetUnit);
    assert.equal(evidence.datum.version, 4n);
    assert.equal(evidence.custodianInstitutionId, gad.id);
    assert.ok(evidence.datum.assignedExaminer);
    assert.ok(evidence.datum.reportCommitment);

    print(evidence);
});


// L02: Current custodian.

await check("L02: Current custodian", async () => {

    const custodian =
        await auditor.getCurrentCustodian(assetUnit);

    assert.equal(custodian.institutionId, gad.id);

    print(custodian);
});


// L03: Pending transfer.

await check("L03: Pending transfer", async () => {

    const transfer =
        await auditor.getPendingTransfer(assetUnit);

    assert.equal(transfer, null);
});


// L04: Institutional registries.

await check("L04: Institutional registries", async () => {

    for (const institution of deployment.institutions) {

        const registry =
            await auditor.getInstitutionRegistry(
                institution.id
            );

        assert.equal(
            registry.institutionId,
            institution.id
        );

        assert.equal(
            registry.datum.supervisor.length,
            56
        );

        print(registry);
    }
});


// L05: Registered supervisors.

await check("L05: Registered supervisors", async () => {

    for (const institution of deployment.institutions) {

        const supervisor =
            await auditor.getCurrentSupervisor(
                institution.id
            );

        assert.equal(supervisor.supervisor.length, 56);

        print(supervisor);
    }
});


// L06: Transaction confirmation.

await check("L06: Transaction confirmation", async () => {

    assert.ok(evidence);

    const transaction =
        await auditor.getTransactionStatus(
            evidence.outputReference.transactionId
        );

    assert.equal(
        transaction.status,
        "CONFIRMED"
    );

    assert.ok(transaction.confirmations >= 1);

    print(transaction);
});


// L07: Complete historical evidence states.

await check("L07: Evidence history", async () => {

    history =
        await auditor.getEvidenceHistory(assetUnit);

    assert.equal(history.length, 5);

    assert.deepEqual(
        history.map(item => item.version),
        [0n, 1n, 2n, 3n, 4n]
    );

    assert.deepEqual(
        history.map(item => item.eventType),
        [
            "REGISTER_EVIDENCE",
            "INITIATE_TRANSFER",
            "ACCEPT_TRANSFER",
            "ASSIGN_EXAMINER",
            "RECORD_REPORT",
        ]
    );

    print(
        history.map(item => ({
            version: item.version,
            eventType: item.eventType,
            transactionId: item.transactionId,
        }))
    );
});


// L08: Institutional custody history.

await check("L08: Custody history", async () => {

    const custody =
        await auditor.getCustodyHistory(assetUnit);

    assert.equal(custody.length, 3);

    assert.equal(
        custody.at(-1).eventType,
        "ACCEPT_TRANSFER"
    );

    assert.equal(
        custody.at(-1).toInstitutionId,
        gad.id
    );

    print(custody);
});


// L09: Independent evidence commitment comparison.

const expectedEvidence =
    process.env.EXPECTED_EVIDENCE_COMMITMENT ??
    commitment("evidence");

if (expectedEvidence) {

    await check("L09: Evidence commitment", async () => {

        const result =
            await auditor.verifyEvidenceIntegrity({
                assetUnit,
                evidenceCommitment: expectedEvidence,
            });

        assert.equal(result.verified, true);

        print(result);
    });

} else {

    skip("L09", "Original evidence commitment not supplied");
}


// L10: Independent historical event verification.

const expectedEvent =
    process.env.EXPECTED_EVENT_COMMITMENT ??
    commitment("record-report");

const expectedEventTx =
    process.env.EXPECTED_EVENT_TX ??
    evidence?.outputReference.transactionId;

if (expectedEvent && expectedEventTx) {

    await check("L10: Historical event commitments", async () => {

        assert.ok(history);

        const labels = [
            "register",
            "initiate-transfer",
            "accept-transfer",
            "assign-examiner",
            "record-report",
        ];

        assert.equal(history.length, labels.length);

        for (let index = 0; index < labels.length; index++) {

            const entry = history[index];

            const expected = commitment(labels[index]);

            const result =
                await auditor.verifyEventCommitment({
                    assetUnit,
                    transactionId: entry.transactionId,
                    eventCommitment: expected,
                });

            assert.equal(
                result.verified,
                true,
                `Commitment mismatch: ${labels[index]}`
            );

            console.log(
                "Verified:",
                labels[index],
                entry.transactionId
            );
        }
    });

} else {

    skip("L10", "Original event commitment or transaction not supplied");
}


// L11: Independent report commitment comparison.

const expectedReport =
    process.env.EXPECTED_REPORT_COMMITMENT ??
    commitment("report");

if (expectedReport) {

    await check("L11: Report commitment", async () => {

        const result =
            await auditor.verifyReportCommitment({
                assetUnit,
                reportCommitment: expectedReport,
            });

        assert.equal(result.verified, true);

        print(result);
    });

} else {

    skip("L11", "Original report commitment not supplied");
}


// L12: Consolidated blockchain audit.

await check("L12: Consolidated audit", async () => {

    const result =
        await auditor.auditEvidence(assetUnit);

    print(result.checks);

    console.log("Audit status:", result.status);

    assert.equal(result.status, "VERIFIED");
});


// L13: Detect a deliberately modified commitment.

await check("L13: Modified commitment detection", async () => {

    assert.ok(evidence);

    const original =
        evidence.datum.evidenceCommitment;

    const modified =
        (original[0] === "0" ? "1" : "0") +
        original.slice(1);

    const result =
        await auditor.verifyEvidenceIntegrity({
            assetUnit,
            evidenceCommitment: modified,
        });

    assert.equal(result.verified, false);

    print(result);
});


// Final validation summary.

console.log("\n===== VALIDATION SUMMARY =====");

console.log("Passed:", passed);
console.log("Failed:", failed);
console.log("Skipped:", skipped);
console.log("Total:", passed + failed + skipped);

if (failed > 0) {
    process.exitCode = 1;
}