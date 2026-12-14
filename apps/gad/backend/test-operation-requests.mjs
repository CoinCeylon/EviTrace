import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createReceiptWorkflow
} from "./blockchain/receipt-workflow.mjs";

import {
    createRegistryWorkflow
} from "./blockchain/registry-workflow.mjs";

import {
    createOperationRequests
} from "./blockchain/operation-requests.mjs";

const keys = {
    admin: "11".repeat(28),
    treasurer: "22".repeat(28),
    supervisor: "33".repeat(28),
    officer: "44".repeat(28),
    examiner: "55".repeat(28)
};

const police = "66".repeat(28);
const commitment = "77".repeat(32);
const policyId = "88".repeat(28);

function fixture(t) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const deployment = {
        network: "preprod",

        institutions: [
            {
                id: "gad",
                administrator: keys.admin,
                institution: {
                    treasury: keys.treasurer
                },
                seed: {
                    transactionId: "99".repeat(32),
                    outputIndex: 0
                },
                registry: {
                    address: "addr_test1registryfixture",
                    registryAssetUnit: "aa".repeat(60)
                }
            },
            {
                id: "police-b",
                institution: { treasury: police }
            }
        ],

        evidence: {
            policyId,
            address: "addr_test1evidencefixture"
        }
    };

    const store = createSqliteTransactions(db);

    const receipts = createReceiptWorkflow({
        db, deployment
    });

    const registry = createRegistryWorkflow({
        db,
        deployment,
        checkSupervisor:
            key => key === keys.supervisor
    });

    receipts.registerVerifiedTransfer({
        transferId: "TR-001",
        assetUnit: policyId + "bb".repeat(32)
    });

    const active = new Set(Object.values(keys));

    let policyAllowed = true;
    let verified = true;

    const requests = createOperationRequests({
        store,
        receipts,
        registryWorkflow: registry,

        // Examination request dispatch will be
        // tested with finalized Evidence fixtures.
        examinations: {
            get: () => null
        },

        walletAuthorization: {
            async requireVerified(session) {
                if (!verified) {
                    throw new Error("Verified wallet required");
                }

                return {
                    userId: session.userId,
                    role: session.role,
                    paymentKeyHash: keys[session.role]
                };
            }
        },

        checkActiveWallet(role, key) {
            return keys[role] === key && active.has(key);
        },

        checkRequestPolicy() {
            return policyAllowed;
        }
    });

    const acceptance = {
        operationId: "OP-ACCEPT",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "TR-001",
        eventCommitment: commitment
    };

    const initialization = {
        operationId: "OP-REGISTRY",
        operationType: "INITIALIZE_REGISTRY",
        subjectId: "GAD",
        targetKeyHash: keys.supervisor
    };

    function create(role, input = acceptance) {
        return requests.create({
            userId: "TEST-" + role,
            role
        }, input);
    }

    return {
        store,
        receipts,
        registry,
        acceptance,
        initialization,
        create,
        active,

        denyPolicy() {
            policyAllowed = false;
        },

        revokeWallet() {
            verified = false;
        }
    };
}

test("Officer creates persistent acceptance request", async t => {
    const f = fixture(t);

    const result = await f.create("officer");

    assert.equal(result.status, "DRAFT");

    assert.equal(
        f.receipts.get("TR-001").status,
        "ACCEPTANCE_PENDING"
    );

    assert.equal(
        f.receipts.get("TR-001").officerKeyHash,
        keys.officer
    );

    assert.equal(
        Object.hasOwn(result, "unsignedTx"),
        false
    );
});

test("repeated acceptance request is idempotent", async t => {
    const f = fixture(t);

    assert.deepEqual(
        await f.create("officer"),
        await f.create("officer")
    );
});

test("reject changed commitment on repeated request", async t => {
    const f = fixture(t);

    await f.create("officer");

    await assert.rejects(
        f.create("officer", {
            ...f.acceptance,
            eventCommitment: "cc".repeat(32)
        }),
        /Conflicting linked application request/
    );
});

test("reject competing acceptance operation", async t => {
    const f = fixture(t);

    await f.create("officer");

    await assert.rejects(
        f.create("officer", {
            ...f.acceptance,
            operationId: "OP-OTHER"
        }),
        /Conflicting linked application request/
    );

    assert.ok(!(await f.store.get("OP-OTHER")));
});

test("Supervisor and Treasurer cannot create acceptance", async t => {
    const f = fixture(t);

    for (const role of ["supervisor", "treasurer"]) {
        await assert.rejects(
            f.create(role),
            /Role not authorized/
        );
    }

    assert.ok(!(await f.store.get("OP-ACCEPT")));
});

test("reject request without verified wallet", async t => {
    const f = fixture(t);

    f.revokeWallet();

    await assert.rejects(
        f.create("officer"),
        /Verified wallet required/
    );
});

test("application policy must authorize operation creation", async t => {
    const f = fixture(t);

    f.denyPolicy();

    await assert.rejects(
        f.create("officer"),
        /Application request policy denied/
    );

    assert.ok(!(await f.store.get("OP-ACCEPT")));
});

test("recover draft created before application linking", async t => {
    const f = fixture(t);

    await f.store.createDraft({
        operationId: "OP-ACCEPT",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "TR-001"
    });

    await f.create("officer");

    assert.equal(
        f.receipts.get("TR-001").operationId,
        "OP-ACCEPT"
    );
});

test("Administrator creates Registry initialization", async t => {
    const f = fixture(t);

    const result = await f.create(
        "admin", f.initialization
    );

    assert.equal(result.status, "DRAFT");

    assert.equal(
        f.registry.get("OP-REGISTRY").newSupervisor,
        keys.supervisor
    );

    assert.deepEqual(
        result,
        await f.create("admin", f.initialization)
    );

    assert.equal(f.registry.history().length, 1);
});

test("reject inactive Supervisor target", async t => {
    const f = fixture(t);

    f.active.delete(keys.supervisor);

    await assert.rejects(
        f.create("admin", f.initialization),
        /Target account is inactive/
    );

    assert.ok(!(await f.store.get("OP-REGISTRY")));
});

test("reject client-selected initiator identity", async t => {
    const f = fixture(t);

    await assert.rejects(
        f.create("officer", {
            ...f.acceptance,
            officerKeyHash: keys.admin
        }),
        /Unexpected operation request fields/
    );
});

import {
    createOperationContext
} from "./blockchain/operation-context.mjs";

import {
    toAssetUnit
} from "@evitrace/blockchain-sdk";

async function contextFixture(t, operationType) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const store = createSqliteTransactions(db);

    const registryRef = {
        transactionId: "a1".repeat(32),
        outputIndex: 0
    };

    const acceptanceRef = {
        transactionId: "a2".repeat(32),
        outputIndex: 0
    };

    const assignmentRef = {
        transactionId: "a3".repeat(32),
        outputIndex: 1
    };

    const incomingRef = {
        transactionId: "a4".repeat(32),
        outputIndex: 0
    };

    const assetUnit =
        policyId + "bb".repeat(32);

    const reportCommitment =
        "a5".repeat(32);

    const registryOperation = [
        "INITIALIZE_REGISTRY",
        "REPLACE_SUPERVISOR"
    ].includes(operationType);

    const subjectId =
        registryOperation ? "GAD" : "TR-001";

    const role = registryOperation
        ? "admin"
        : operationType === "RECORD_REPORT"
            ? "examiner"
            : "officer";

    const deployment = {
        network: "preprod",

        institutions: [{
            id: "gad",
            administrator: keys.admin,
            institution: {
                treasury: keys.treasurer
            }
        }],

        evidence: { policyId }
    };

    await store.createDraft({
        operationId: "OP-CURRENT",
        operationType,
        subjectId
    });

    async function previous(
        operationId,
        type,
        subject,
        outputReference,
        datum = {}
    ) {
        const draft = await store.createDraft({
            operationId,
            operationType: type,
            subjectId: subject
        });

        const record = {
            ...draft,
            status: "APPLIED",
            atomicPreparation: true,

            confirmedOutput: {
                outputReference,
                datum
            }
        };

        db.prepare(`
            UPDATE gad_cardano_operations
            SET status = ?, record = ?
            WHERE operation_id = ?
        `).run(
            record.status,
            JSON.stringify(record),
            operationId
        );

        return record;
    }

    await previous(
        "OP-ACCEPTED",
        "ACCEPT_EVIDENCE",
        "TR-001",
        acceptanceRef
    );

    await previous(
        "OP-ASSIGNED",
        "ASSIGN_EXAMINER",
        "TR-001",
        assignmentRef
    );

    const registryDatum = {
        supervisor: keys.supervisor,
        version: "0"
    };

    await previous(
        "OP-REGISTRY-OLD",
        "INITIALIZE_REGISTRY",
        "GAD",
        registryRef,
        registryDatum
    );

    const receipt = {
        transferId: "TR-001",
        assetUnit,

        operationId:
            operationType === "ACCEPT_EVIDENCE"
                ? "OP-CURRENT"
                : "OP-ACCEPTED",

        status:
            operationType === "ACCEPT_EVIDENCE"
                ? "ACCEPTANCE_PENDING"
                : "ACCEPTED",

        officerKeyHash: keys.officer,
        eventCommitment: commitment
    };

    const examination = {
        status: operationType === "RECORD_REPORT"
            ? "REPORT_PENDING"
            : "ASSIGNMENT_PENDING",

        assignment: {
            operationId:
                operationType === "ASSIGN_EXAMINER"
                    ? "OP-CURRENT"
                    : "OP-ASSIGNED",

            initiator: keys.officer,
            examinerKeyHash: keys.examiner,
            eventCommitment: commitment
        },

        report: {
            operationId: "OP-CURRENT",
            initiator: keys.examiner,
            eventCommitment: commitment,
            reportCommitment
        }
    };

    const registryRequest = {
        operationId: "OP-CURRENT",
        operationType,
        status: "PENDING",
        newSupervisor: keys.supervisor,

        previous:
            operationType === "REPLACE_SUPERVISOR"
                ? {
                    operationId: "OP-REGISTRY-OLD",
                    datum: registryDatum,
                    outputReference: registryRef
                }
                : null
    };

    // Synthetic reviewed application records.
    // The transaction database is real SQLite.

    const review = {
        assetUnit,
        eventCommitment: commitment,
        evidenceReference: incomingRef
    };

    let policyAllowed = true;
    let finalized = true;
    let registryAvailable = true;

    const active = new Set(Object.values(keys));

    const context = createOperationContext({
        store,
        deployment,

        receipts: {
            get: () => structuredClone(receipt),
            canAssignExaminer: () => finalized,
            checkApplicationApplied: () => finalized
        },

        examinations: {
            get: () => structuredClone(examination),
            checkApplicationApplied: () => finalized
        },

        registryWorkflow: {
            get: () => structuredClone(registryRequest),

            current: () => registryAvailable
                ? {
                    datum: registryDatum,
                    outputReference: registryRef
                }
                : null,

            checkApplicationApplied: () => finalized
        },

        walletAuthorization: {
            async requireVerified(session) {
                return {
                    userId: session.userId,
                    role: session.role,
                    paymentKeyHash: keys[session.role]
                };
            }
        },

        checkActiveWallet(role, key) {
            return keys[role] === key &&
                active.has(key);
        },

        readReviewedAcceptance() {
            return structuredClone(review);
        },

        checkPreparationPolicy() {
            return policyAllowed;
        }
    });

    return {
        store,
        active,
        assetUnit,
        incomingRef,
        acceptanceRef,
        assignmentRef,
        registryRef,
        review,
        reportCommitment,

        resolve(requestedRole = role) {
            return context.resolve({
                userId: "TEST-USER",
                role: requestedRole
            }, "OP-CURRENT");
        },

        denyPolicy() {
            policyAllowed = false;
        },

        removeFinalization() {
            finalized = false;
        },

        removeRegistry() {
            registryAvailable = false;
        }
    };
}

test("derive acceptance inputs from stored review", async t => {
    const f = await contextFixture(
        t, "ACCEPT_EVIDENCE"
    );

    const result = await f.resolve();

    assert.equal(
        toAssetUnit(result.builderInput.assetId),
        f.assetUnit
    );

    assert.equal(
        result.builderInput.officer,
        keys.officer
    );

    assert.deepEqual(
        result.builderInput.expectedEvidenceRef,
        f.incomingRef
    );
});

test("derive examiner assignment from confirmed receipt", async t => {
    const f = await contextFixture(
        t, "ASSIGN_EXAMINER"
    );

    const result = await f.resolve();

    assert.equal(
        result.builderInput.examiner,
        keys.examiner
    );

    assert.deepEqual(
        result.builderInput.expectedEvidenceRef,
        f.acceptanceRef
    );
});

test("derive report from finalized examiner assignment", async t => {
    const f = await contextFixture(
        t, "RECORD_REPORT"
    );

    const result = await f.resolve();

    assert.equal(
        result.builderInput.reportCommitment,
        f.reportCommitment
    );

    assert.deepEqual(
        result.builderInput.expectedEvidenceRef,
        f.assignmentRef
    );
});

test("derive institutional Registry initialization", async t => {
    const f = await contextFixture(
        t, "INITIALIZE_REGISTRY"
    );

    const result = await f.resolve();

    assert.equal(
        result.builderInput.administrator,
        keys.admin
    );

    assert.equal(
        result.builderInput.newSupervisor,
        keys.supervisor
    );

    assert.equal(
        Object.hasOwn(
            result.builderInput,
            "expectedRegistryRef"
        ),
        false
    );
});

test("derive Registry replacement from finalized Registry", async t => {
    const f = await contextFixture(
        t, "REPLACE_SUPERVISOR"
    );

    const result = await f.resolve();

    assert.deepEqual(
        result.builderInput.expectedRegistryRef,
        f.registryRef
    );
});

test("reject wrong operation initiator role", async t => {
    const f = await contextFixture(
        t, "ACCEPT_EVIDENCE"
    );

    await assert.rejects(
        f.resolve("treasurer"),
        /Unauthorized operation initiator/
    );
});

test("reject changed acceptance review commitment", async t => {
    const f = await contextFixture(
        t, "ACCEPT_EVIDENCE"
    );

    f.review.eventCommitment =
        "ff".repeat(32);

    await assert.rejects(
        f.resolve(),
        /Verified acceptance review required/
    );
});

test("reject inactive assigned examiner", async t => {
    const f = await contextFixture(
        t, "ASSIGN_EXAMINER"
    );

    f.active.delete(keys.examiner);

    await assert.rejects(
        f.resolve(),
        /Matching pending examiner assignment required/
    );
});

test("reject unavailable finalized Supervisor", async t => {
    const f = await contextFixture(
        t, "ACCEPT_EVIDENCE"
    );

    f.removeRegistry();

    await assert.rejects(
        f.resolve(),
        /Finalized active Supervisor required/
    );
});

test("reject assignment without finalized receipt", async t => {
    const f = await contextFixture(
        t, "ASSIGN_EXAMINER"
    );

    f.removeFinalization();

    await assert.rejects(
        f.resolve(),
        /Finalized Evidence receipt required/
    );
});

test("reject context when preparation policy denies", async t => {
    const f = await contextFixture(
        t, "ACCEPT_EVIDENCE"
    );

    f.denyPolicy();

    await assert.rejects(
        f.resolve(),
        /Application preparation policy denied/
    );
});

test("reject inactive institutional Treasurer", async t => {
    const f = await contextFixture(
        t, "INITIALIZE_REGISTRY"
    );

    f.active.delete(keys.treasurer);

    await assert.rejects(
        f.resolve(),
        /Active institutional Treasurer required/
    );
});
