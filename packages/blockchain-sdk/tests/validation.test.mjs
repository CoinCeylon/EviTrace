
import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    assertVerificationKeyHash,
    assertPolicyId,
    assertAssetName,
    assertCommitment,
    assertVersion,
    assertOutputReference,
    assertInstitutions,
    assertEvidenceDatum,
    assertSupervisorRegistryParameters,
} from "../dist/index.js";

// Test fixtures
const policeA = {
    kind: InstitutionKind.Police,
    treasury: "11".repeat(28),
    registryPolicyId: "aa".repeat(28),
    registryAssetName: "bb".repeat(32),
};

const policeB = {
    kind: InstitutionKind.Police,
    treasury: "22".repeat(28),
    registryPolicyId: "cc".repeat(28),
    registryAssetName: "dd".repeat(32),
};

const validDatum = {
    assetName: "11".repeat(32),
    caseLinkCommitment: "22".repeat(32),
    evidenceCommitment: "33".repeat(32),
    custodian: policeA.treasury,
    assignedExaminer: null,
    pendingRecipient: null,
    reportCommitment: null,
    eventCommitment: "44".repeat(32),
    version: 0n,
};

// Key hash and commitment validation
test("Accept valid verification key hash", () => {
    assert.doesNotThrow(() =>
        assertVerificationKeyHash("ab".repeat(28))
    );
});

test("Reject invalid key hash length", () => {
    assert.throws(() =>
        assertVerificationKeyHash("ab".repeat(27))
    );
});

test("Reject non-hexadecimal key hash", () => {
    assert.throws(() =>
        assertVerificationKeyHash("zz".repeat(28))
    );
});

test("Accept valid policy ID", () => {
    assert.doesNotThrow(() =>
        assertPolicyId("ab".repeat(28))
    );
});

test("Reject invalid policy ID", () => {
    assert.throws(() =>
        assertPolicyId("abcd")
    );
});

test("Accept valid asset name", () => {
    assert.doesNotThrow(() =>
        assertAssetName("ab".repeat(32))
    );
});

test("Reject invalid asset name", () => {
    assert.throws(() =>
        assertAssetName("ab".repeat(31))
    );
});

test("Accept valid commitment", () => {
    assert.doesNotThrow(() =>
        assertCommitment("ab".repeat(32))
    );
});

test("Reject invalid commitment", () => {
    assert.throws(() =>
        assertCommitment("abcd")
    );
});

// Version validation
test("Accept non-negative bigint version", () => {
    assert.doesNotThrow(() =>
        assertVersion(0n)
    );
});

test("Reject negative version", () => {
    assert.throws(() =>
        assertVersion(-1n)
    );
});

test("Reject number instead of bigint", () => {
    assert.throws(() =>
        assertVersion(1)
    );
});

// Output reference validation
test("Accept valid output reference", () => {
    assert.doesNotThrow(() =>
        assertOutputReference({
            transactionId: "ab".repeat(32),
            outputIndex: 0,
        })
    );
});

test("Reject negative output index", () => {
    assert.throws(() =>
        assertOutputReference({
            transactionId: "ab".repeat(32),
            outputIndex: -1,
        })
    );
});

test("Reject fractional output index", () => {
    assert.throws(() =>
        assertOutputReference({
            transactionId: "ab".repeat(32),
            outputIndex: 1.5,
        })
    );
});

// Institution configuration validation
test("Accept valid institution configuration", () => {
    assert.doesNotThrow(() =>
        assertInstitutions([policeA, policeB])
    );
});

test("Reject empty institution configuration", () => {
    assert.throws(() =>
        assertInstitutions([])
    );
});

test("Reject duplicate treasury identity", () => {
    assert.throws(() =>
        assertInstitutions([
            policeA,
            {
                ...policeB,
                treasury: policeA.treasury,
            },
        ])
    );
});

test("Reject duplicate registry policy ID", () => {
    assert.throws(() =>
        assertInstitutions([
            policeA,
            {
                ...policeB,
                registryPolicyId:
                    policeA.registryPolicyId.toUpperCase(),
            },
        ])
    );
});

// Supervisor Registry validation
test("Reject identical administrator and treasury", () => {
    assert.throws(() =>
        assertSupervisorRegistryParameters({
            administrator: policeA.treasury,
            treasury: policeA.treasury,
            seed: {
                transactionId: "ab".repeat(32),
                outputIndex: 0,
            },
        })
    );
});

// Evidence datum validation
test("Accept valid evidence datum", () => {
    assert.doesNotThrow(() =>
        assertEvidenceDatum(validDatum)
    );
});

test("Reject invalid evidence commitment", () => {
    assert.throws(() =>
        assertEvidenceDatum({
            ...validDatum,
            evidenceCommitment: "abcd",
        })
    );
});

test("Reject self-directed pending transfer", () => {
    assert.throws(() =>
        assertEvidenceDatum({
            ...validDatum,
            pendingRecipient: validDatum.custodian,
        })
    );
});

test("Reject custodian treasury as examiner", () => {
    assert.throws(() =>
        assertEvidenceDatum({
            ...validDatum,
            assignedExaminer: validDatum.custodian,
        })
    );
});

test("Reject negative evidence version", () => {
    assert.throws(() =>
        assertEvidenceDatum({
            ...validDatum,
            version: -1n,
        })
    );
});
