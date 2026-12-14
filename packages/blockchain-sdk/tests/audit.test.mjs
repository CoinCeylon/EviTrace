import test from "node:test";
import assert from "node:assert/strict";

import {
    classifyEvidenceTransition,
    buildEvidenceHistory,
    buildCustodyHistory,
    validateEvidenceHistory,
    verifyCommitment,
} from "../dist/index.js";


// Test identities.

const POLICE = "11".repeat(28);
const GAD = "22".repeat(28);
const EXAMINER = "33".repeat(28);

const POLICY = "aa".repeat(28);
const ASSET_NAME = "bb".repeat(32);
const ASSET_UNIT = POLICY + ASSET_NAME;

const CASE_COMMITMENT = "cc".repeat(32);
const EVIDENCE_COMMITMENT = "dd".repeat(32);
const REPORT_COMMITMENT = "ee".repeat(32);


// Generate deterministic event commitments.

function eventCommitment(version) {
    return Number(version + 1n)
        .toString(16)
        .padStart(2, "0")
        .repeat(32);
}


// Initial evidence registration.

const registered = {
    assetName: ASSET_NAME,
    caseLinkCommitment: CASE_COMMITMENT,
    evidenceCommitment: EVIDENCE_COMMITMENT,
    custodian: POLICE,
    assignedExaminer: null,
    pendingRecipient: null,
    reportCommitment: null,
    eventCommitment: eventCommitment(0n),
    version: 0n,
};


// Transfer initiation.

const initiated = {
    ...registered,
    pendingRecipient: GAD,
    eventCommitment: eventCommitment(1n),
    version: 1n,
};


// Transfer acceptance.

const accepted = {
    ...initiated,
    custodian: GAD,
    pendingRecipient: null,
    eventCommitment: eventCommitment(2n),
    version: 2n,
};


// Examiner assignment.

const assigned = {
    ...accepted,
    assignedExaminer: EXAMINER,
    eventCommitment: eventCommitment(3n),
    version: 3n,
};


// Report recording.

const reported = {
    ...assigned,
    reportCommitment: REPORT_COMMITMENT,
    eventCommitment: eventCommitment(4n),
    version: 4n,
};


// Build a mock evidence state.

function createState(datum) {

    return {
        assetId: {
            policyId: POLICY,
            assetName: ASSET_NAME,
        },

        assetUnit: ASSET_UNIT,

        address: "test-script-address",

        outputReference: {
            transactionId: eventCommitment(
                datum.version
            ),

            outputIndex: 0,
        },

        datum,

        custodianInstitutionId:
            datum.custodian === POLICE
                ? "POLICE_A"
                : "GAD",

        pendingRecipientInstitutionId:
            datum.pendingRecipient === GAD
                ? "GAD"
                : null,
    };
}


const states = [
    registered,
    initiated,
    accepted,
    assigned,
    reported,
].map(createState);


// Transition classification tests.

test("A01: Recognize evidence registration", () => {

    assert.equal(
        classifyEvidenceTransition(null, registered),
        "REGISTER_EVIDENCE"
    );
});


test("A02: Recognize transfer initiation", () => {

    assert.equal(
        classifyEvidenceTransition(registered, initiated),
        "INITIATE_TRANSFER"
    );
});


test("A03: Recognize transfer acceptance", () => {

    assert.equal(
        classifyEvidenceTransition(initiated, accepted),
        "ACCEPT_TRANSFER"
    );
});


test("A04: Recognize examiner assignment", () => {

    assert.equal(
        classifyEvidenceTransition(accepted, assigned),
        "ASSIGN_EXAMINER"
    );
});


test("A05: Recognize report recording", () => {

    assert.equal(
        classifyEvidenceTransition(assigned, reported),
        "RECORD_REPORT"
    );
});


test("A06: Reject registration with pending recipient", () => {

    assert.equal(
        classifyEvidenceTransition(null, {
            ...registered,
            pendingRecipient: GAD,
        }),
        "UNKNOWN"
    );
});


test("A07: Reject skipped evidence version", () => {

    assert.equal(
        classifyEvidenceTransition(registered, accepted),
        "UNKNOWN"
    );
});


test("A08: Reject changed evidence commitment", () => {

    assert.equal(
        classifyEvidenceTransition(registered, {
            ...initiated,
            evidenceCommitment: "ff".repeat(32),
        }),
        "UNKNOWN"
    );
});


test("A09: Reject changed case commitment", () => {

    assert.equal(
        classifyEvidenceTransition(registered, {
            ...initiated,
            caseLinkCommitment: "ff".repeat(32),
        }),
        "UNKNOWN"
    );
});


test("A10: Reject unchanged event commitment", () => {

    assert.equal(
        classifyEvidenceTransition(registered, {
            ...initiated,
            eventCommitment:
                registered.eventCommitment,
        }),
        "UNKNOWN"
    );
});


// History reconstruction tests.

test("A11: Reconstruct complete evidence history", () => {

    const history = buildEvidenceHistory(states);

    assert.deepEqual(
        history.map(entry => entry.eventType),

        [
            "REGISTER_EVIDENCE",
            "INITIATE_TRANSFER",
            "ACCEPT_TRANSFER",
            "ASSIGN_EXAMINER",
            "RECORD_REPORT",
        ]
    );
});


test("A12: Sort historical states by version", () => {

    const history = buildEvidenceHistory(
        [...states].reverse()
    );

    assert.deepEqual(
        history.map(entry => entry.version),
        [0n, 1n, 2n, 3n, 4n]
    );
});


test("A13: Reconstruct custody history", () => {

    const history = buildCustodyHistory(
        buildEvidenceHistory(states)
    );

    assert.equal(history.length, 3);

    assert.equal(
        history[0].toInstitutionId,
        "POLICE_A"
    );

    assert.equal(
        history[1].fromInstitutionId,
        "POLICE_A"
    );

    assert.equal(
        history[1].toInstitutionId,
        "GAD"
    );

    assert.equal(
        history[2].eventType,
        "ACCEPT_TRANSFER"
    );

    assert.equal(
        history[2].toInstitutionId,
        "GAD"
    );
});


test("A14: Validate complete evidence history", () => {

    const checks = validateEvidenceHistory(
        buildEvidenceHistory(states),
        states.at(-1)
    );

    assert.ok(
        checks.every(check => check.passed)
    );
});


test("A15: Detect missing historical state", () => {

    const incomplete = [
        states[0],
        states[2],
        states[3],
        states[4],
    ];

    const checks = validateEvidenceHistory(
        buildEvidenceHistory(incomplete),
        states.at(-1)
    );

    assert.equal(
        checks.find(
            check =>
                check.name === "CONTINUOUS_VERSIONS"
        ).passed,
        false
    );
});


test("A16: Detect incorrect latest state", () => {

    const checks = validateEvidenceHistory(
        buildEvidenceHistory(states),
        states[3]
    );

    assert.equal(
        checks.find(
            check =>
                check.name === "CURRENT_STATE_MATCH"
        ).passed,
        false
    );
});


test("A17: Detect duplicate historical version", () => {

    const duplicate = [
        ...states,
        states[2],
    ];

    const checks = validateEvidenceHistory(
        buildEvidenceHistory(duplicate),
        states.at(-1)
    );

    assert.equal(
        checks.find(
            check =>
                check.name === "CONTINUOUS_VERSIONS"
        ).passed,
        false
    );
});


// Commitment verification tests.

test("A18: Verify matching evidence commitment", () => {

    const result = verifyCommitment(
        EVIDENCE_COMMITMENT,
        EVIDENCE_COMMITMENT
    );

    assert.equal(result.verified, true);
});


test("A19: Detect mismatched commitment", () => {

    const result = verifyCommitment(
        EVIDENCE_COMMITMENT,
        REPORT_COMMITMENT
    );

    assert.equal(result.verified, false);
});


test("A20: Detect missing report commitment", () => {

    const result = verifyCommitment(
        REPORT_COMMITMENT,
        null
    );

    assert.equal(result.verified, false);
});


test("A21: Normalize commitment hexadecimal case", () => {

    const result = verifyCommitment(
        EVIDENCE_COMMITMENT.toUpperCase(),
        EVIDENCE_COMMITMENT
    );

    assert.equal(result.verified, true);
});


test("A22: Reject malformed commitment", () => {

    assert.throws(
        () => verifyCommitment(
            "invalid",
            EVIDENCE_COMMITMENT
        )
    );
});