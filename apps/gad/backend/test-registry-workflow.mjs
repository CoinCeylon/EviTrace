import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createRegistryWorkflow
} from "./blockchain/registry-workflow.mjs";

const administrator = "11".repeat(28);
const treasury = "22".repeat(28);
const supervisorA = "33".repeat(28);
const supervisorB = "44".repeat(28);

const registryAddress = "addr_test1registryfixture";
const registryAssetUnit = "55".repeat(60);

const seed = {
    transactionId: "66".repeat(32),
    outputIndex: 0
};

const deployment = {
    network: "preprod",

    institutions: [{
        id: "gad",
        administrator,
        seed,

        institution: { treasury },

        registry: {
            address: registryAddress,
            registryAssetUnit
        }
    }]
};

async function fixture(t) {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    const transactions =
        createSqliteTransactions(db);

    const active = new Set([
        supervisorA,
        supervisorB
    ]);

    const registry = createRegistryWorkflow({
        db,
        deployment,

        checkSupervisor:
            key => active.has(key)
    });

    await transactions.createDraft({
        operationId: "REG-001",
        operationType: "INITIALIZE_REGISTRY",
        subjectId: "GAD"
    });

    await transactions.createDraft({
        operationId: "REG-002",
        operationType: "REPLACE_SUPERVISOR",
        subjectId: "GAD"
    });

    function request(overrides = {}) {
        return registry.requestChange({
            operationId: "REG-001",
            administratorKeyHash: administrator,
            newSupervisor: supervisorA,
            ...overrides
        });
    }

    function makeRecord({
        replacement = false,
        previous = null
    } = {}) {
        const txId = replacement
            ? "88".repeat(32)
            : "77".repeat(32);

        const datum = {
            supervisor: replacement
                ? supervisorB
                : supervisorA,

            version: replacement ? "1" : "0"
        };

        return {
            operationId: replacement
                ? "REG-002"
                : "REG-001",

            operationType: replacement
                ? "REPLACE_SUPERVISOR"
                : "INITIALIZE_REGISTRY",

            subjectId: "GAD",
            status: "CONFIRMED",
            atomicPreparation: true,
            expectedTxId: txId,
            submittedTxId: txId,

            requiredSigners: [
                administrator,
                treasury
            ],

            signerRoles: {
                administrator,
                treasury
            },

            previousState:
                previous?.datum || null,

            reservationEntries: [{
                purpose: replacement
                    ? "registry-state"
                    : "registry-seed",

                reference: replacement
                    ? previous.outputReference
                    : seed
            }],

            expectedState: {
                address: registryAddress,
                assetUnit: registryAssetUnit,
                datum
            },

            confirmedOutput: {
                datum: structuredClone(datum),

                outputReference: {
                    transactionId: txId,
                    outputIndex: 0
                }
            }
        };
    }

    function save(record) {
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

    function finalizeInitial() {
        request();

        const record = makeRecord();

        save(record);

        registry.applyConfirmed("REG-001");

        record.status = "APPLIED";
        save(record);

        return record;
    }

    function requestReplacement() {
        return request({
            operationId: "REG-002",
            newSupervisor: supervisorB
        });
    }

    return {
        db,
        transactions,
        registry,
        active,
        request,
        makeRecord,
        save,
        finalizeInitial,
        requestReplacement
    };
}

test("require correct institutional Administrator", async t => {
    const f = await fixture(t);

    assert.throws(
        () => f.request({
            administratorKeyHash: supervisorA
        }),
        /Administrator required/
    );
});

test("reject inactive or unregistered Supervisor", async t => {
    const f = await fixture(t);

    f.active.delete(supervisorA);

    assert.throws(
        () => f.request(),
        /Active Supervisor account required/
    );
});

test("initialize Registry as pending", async t => {
    const f = await fixture(t);

    assert.equal(f.request().status, "PENDING");
    assert.equal(f.registry.current(), null);
});

test("prevent competing pending Registry operations", async t => {
    const f = await fixture(t);
    f.request();

    assert.throws(
        () => f.requestReplacement(),
        /Previous Registry operation not finalized/
    );
});

test("validate requested Registry identity and supervisor", async t => {
    const f = await fixture(t);
    f.request();

    const record = f.makeRecord();

    assert.equal(
        f.registry.checkApplicationOperation(record),
        true
    );

    record.expectedState.datum.supervisor = supervisorB;

    assert.equal(
        f.registry.checkApplicationOperation(record),
        false
    );
});

test("reject incorrect Registry initialization seed", async t => {
    const f = await fixture(t);
    f.request();

    const record = f.makeRecord();

    record.reservationEntries[0].reference = {
        transactionId: "ff".repeat(32),
        outputIndex: 0
    };

    assert.equal(
        f.registry.checkApplicationOperation(record),
        false
    );
});

test("prevent activation before blockchain confirmation", async t => {
    const f = await fixture(t);
    f.request();

    const record = f.makeRecord();

    record.status = "SUBMITTED";
    f.save(record);

    assert.throws(
        () => f.registry.applyConfirmed("REG-001"),
        /Verified Registry confirmation required/
    );
});

test("wait for finalization and reconcile idempotently", async t => {
    const f = await fixture(t);
    f.request();

    const record = f.makeRecord();

    f.save(record);

    const first = f.registry.applyConfirmed("REG-001");

    assert.deepEqual(
        first,
        f.registry.applyConfirmed("REG-001")
    );

    assert.equal(f.registry.current(), null);

    record.status = "APPLIED";
    f.save(record);

    assert.equal(
        f.registry.current().datum.supervisor,
        supervisorA
    );
});

test("replace Supervisor and retain previous history", async t => {
    const f = await fixture(t);

    f.finalizeInitial();

    const previous = f.registry.current();

    f.requestReplacement();

    const record = f.makeRecord({
        replacement: true,
        previous
    });

    assert.equal(
        f.registry.checkApplicationOperation(record),
        true
    );

    f.save(record);
    f.registry.applyConfirmed("REG-002");

    assert.equal(f.registry.current(), null);

    record.status = "APPLIED";
    f.save(record);

    assert.equal(
        f.registry.current().datum.supervisor,
        supervisorB
    );

    assert.equal(
        f.registry.current().datum.version,
        "1"
    );

    assert.equal(f.registry.history().length, 2);
});

test("reject replacement using stale Registry state", async t => {
    const f = await fixture(t);

    f.finalizeInitial();

    const previous = f.registry.current();

    f.requestReplacement();

    const record = f.makeRecord({
        replacement: true,
        previous
    });

    record.reservationEntries[0].reference = {
        transactionId: "ff".repeat(32),
        outputIndex: 0
    };

    assert.equal(
        f.registry.checkApplicationOperation(record),
        false
    );
});

test("reject replacement with same Supervisor", async t => {
    const f = await fixture(t);

    f.finalizeInitial();

    assert.throws(
        () => f.request({
            operationId: "REG-002"
        }),
        /Supervisor is unchanged/
    );
});

test("preserve confirmed history but deny inactive Supervisor", async t => {
    const f = await fixture(t);
    f.request();

    const record = f.makeRecord();

    f.active.delete(supervisorA);

    assert.equal(
        f.registry.checkApplicationOperation(record),
        false
    );

    // Already confirmed blockchain results must
    // still be recorded even after account revocation.

    f.save(record);

    f.registry.applyConfirmed("REG-001");

    record.status = "APPLIED";
    f.save(record);

    assert.equal(
        f.registry.checkApplicationApplied(record),
        true
    );

    assert.equal(f.registry.current(), null);
});

import {
    serializeSupervisorRegistryDatum,
    encodePlutusData
} from "@evitrace/blockchain-sdk";

import {
    createSqliteReservations
} from "./blockchain/reservations.mjs";

import {
    createWorkflowCoordinator
} from "./blockchain/workflow-coordinator.mjs";

async function coordinatorFixture(t) {
    const f = await fixture(t);

    const reservations =
        createSqliteReservations(f.db);

    const unused = {
        checkApplicationOperation: () => false,
        checkApplicationApplied: () => false,

        applyConfirmedAcceptance() {
            throw new Error("Unexpected receipt dispatch");
        },

        applyConfirmed() {
            throw new Error("Unexpected examination dispatch");
        }
    };

    const coordinator = createWorkflowCoordinator({
        store: f.transactions,
        receipts: unused,
        examinations: unused,
        registryWorkflow: f.registry
    });

    async function prepare({
        replacement = false,
        previous = null
    } = {}) {
        if (replacement) {
            f.requestReplacement();
        } else {
            f.request();
        }

        const template = f.makeRecord({
            replacement,
            previous
        });

        const stateInput =
            template.reservationEntries[0].reference;

        const collateral = {
            transactionId: "99".repeat(32),
            outputIndex: 0
        };

        function refs(reference) {
            assert.equal(reference.outputIndex, 0);

            return "81825820" +
                reference.transactionId + "00";
        }

        // Synthetic unsigned CBOR.
        // Never submit this transaction to Cardano.

        const unsignedTx =
            "84a5" +
            "00" + refs(stateInput) +
            "0180" +
            "0200" +
            "0d" + refs(collateral) +
            "0e82" +
            "581c" + administrator +
            "581c" + treasury +
            "a0f5f6";

        const prepared =
            await f.transactions.prepareReserved(
                template.operationId,
                {
                    operationType:
                        template.operationType,

                    unsignedTx,

                    requiredSigners:
                        template.requiredSigners,

                    signerRoles:
                        template.signerRoles,

                    previousState:
                        template.previousState,

                    expectedState:
                        template.expectedState,

                    reservationEntries: [
                        ...template.reservationEntries,
                        {
                            purpose: "collateral",
                            reference: collateral
                        }
                    ]
                }
            );

        assert.equal(
            coordinator.checkApplicationOperation(prepared),
            true
        );

        // Simulate the post-submission state only.
        // Reconciliation and finalization use the real store.

        f.save({
            ...prepared,
            status: "SUBMITTED",
            submittedTxId: prepared.expectedTxId
        });

        const datum = template.expectedState.datum;

        const observation = {
            transactionId: prepared.expectedTxId,
            confirmations: 8,
            validContract: true,

            outputs: [{
                input: {
                    txHash: prepared.expectedTxId,
                    outputIndex: 0
                },

                output: {
                    address: registryAddress,

                    amount: [
                        {
                            unit: "lovelace",
                            quantity: "3000000"
                        },
                        {
                            unit: registryAssetUnit,
                            quantity: "1"
                        }
                    ],

                    plutusData: encodePlutusData(
                        serializeSupervisorRegistryDatum({
                            supervisor: datum.supervisor,
                            version: BigInt(datum.version)
                        })
                    )
                }
            }]
        };

        const options = {
            minimumConfirmations: 3,

            observeTransaction: async () =>
                structuredClone(observation)
        };

        return {
            prepared,
            observation,
            options,

            reconcile() {
                return coordinator.reconcileOperation(
                    prepared.operationId,
                    options
                );
            }
        };
    }

    return {
        ...f,
        reservations,
        coordinator,
        prepare
    };
}

test("unified coordinator applies and finalizes Registry", async t => {
    const f = await coordinatorFixture(t);
    const op = await f.prepare();

    const result = await op.reconcile();

    assert.equal(result.status, "APPLIED");

    assert.equal(
        f.registry.current().datum.supervisor,
        supervisorA
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("replace Registry after genuine store confirmation metadata", async t => {
    const f = await coordinatorFixture(t);

    const first = await f.prepare();
    await first.reconcile();

    const previous = f.registry.current();

    const second = await f.prepare({
        replacement: true,
        previous
    });

    const result = await second.reconcile();

    assert.equal(result.status, "APPLIED");

    assert.equal(
        f.registry.current().datum.supervisor,
        supervisorB
    );

    assert.equal(f.registry.history().length, 2);
});

test("unconfirmed transaction retains application pending state", async t => {
    const f = await coordinatorFixture(t);
    const op = await f.prepare();

    op.options.observeTransaction =
        async () => null;

    const result = await op.reconcile();

    assert.equal(result.status, "SUBMITTED");
    assert.equal(f.registry.current(), null);

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("lost confirmation prevents application reconciliation", async t => {
    const f = await coordinatorFixture(t);
    const op = await f.prepare();

    await f.transactions.reconcile(
        op.prepared.operationId,
        op.options
    );

    op.options.observeTransaction =
        async () => null;

    await assert.rejects(
        op.reconcile(),
        /Fresh blockchain confirmation unavailable/
    );

    assert.equal(
        f.registry.get("REG-001").status,
        "PENDING"
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("coordinator resumes after interruption during finalization", async t => {
    const f = await coordinatorFixture(t);
    const op = await f.prepare();

    let calls = 0;

    op.options.observeTransaction = async () => {
        calls++;

        if (calls >= 3) {
            throw new Error("Provider unavailable");
        }

        return structuredClone(op.observation);
    };

    await assert.rejects(
        op.reconcile(),
        /Provider unavailable/
    );

    assert.equal(
        f.registry.get("REG-001").status,
        "RECORDED"
    );

    assert.equal(f.registry.current(), null);

    assert.equal(
        (await f.reservations.list()).length,
        2
    );

    op.options.observeTransaction = async () =>
        structuredClone(op.observation);

    const recovered = await op.reconcile();

    assert.equal(recovered.status, "APPLIED");

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("unified reconciliation is idempotent", async t => {
    const f = await coordinatorFixture(t);
    const op = await f.prepare();

    const first = await op.reconcile();
    const second = await op.reconcile();

    assert.deepEqual(first, second);
    assert.equal(f.registry.history().length, 1);
});

test("prevent reconciliation of unprepared operation", async t => {
    const f = await coordinatorFixture(t);

    await assert.rejects(
        f.coordinator.reconcileOperation(
            "REG-001",
            {
                minimumConfirmations: 3,
                observeTransaction: async () => null
            }
        ),
        /Atomically prepared operation required/
    );
});

import {
    createOperationPreparation
} from "./blockchain/operation-preparation.mjs";

async function preparationFixture(
    t,
    { linkRequest = true } = {}
) {
    const f = await coordinatorFixture(t);

    if (linkRequest) {
        f.request();
    }

    const preparation = createOperationPreparation({
        store: f.transactions,
        workflows: f.coordinator,
        deployment
    });

    const template = f.makeRecord();

    const collateral = {
        transactionId: "99".repeat(32),
        outputIndex: 0
    };

    const stateInput =
        template.reservationEntries[0].reference;

    function refs(reference) {
        assert.equal(reference.outputIndex, 0);

        return "81825820" +
            reference.transactionId + "00";
    }

    // Synthetic CBOR for offline testing only.
    //
    // Body field 3 = expiry slot 150.
    // Body field 8 = validity start slot 90.
    //
    // No live submission is attempted.

    const unsignedTx =
        "84a7" +
        "00" + refs(stateInput) +
        "0180" +
        "0200" +
        "031896" +
        "08185a" +
        "0d" + refs(collateral) +
        "0e82" +
        "581c" + administrator +
        "581c" + treasury +
        "a0f5f6";

    const plan = {
        operationType: template.operationType,
        unsignedTx,

        requiredSigners:
            template.requiredSigners,

        signerRoles:
            template.signerRoles,

        previousState:
            template.previousState,

        expectedState:
            template.expectedState,

        reservationEntries: [
            ...template.reservationEntries,

            {
                purpose: "collateral",
                reference: collateral
            }
        ]
    };

    let builds = 0;

    const validityCalls = [];

    const adapter = {
        createBuilder() {
            return {
                invalidBefore(slot) {
                    validityCalls.push(["start", slot]);
                },

                invalidHereafter(slot) {
                    validityCalls.push(["end", slot]);
                }
            };
        }
    };

    const options = {
        adapter,
        validFromSlot: 90,
        validUntilSlot: 150,

        async build(scopedAdapter) {
            builds++;

            scopedAdapter.createBuilder();

            return structuredClone(plan);
        }
    };

    function prepare() {
        return preparation.prepareLinkedOperation(
            "REG-001",
            options
        );
    }

    return {
        ...f,
        plan,
        options,
        prepare,
        validityCalls,

        getBuildCount() {
            return builds;
        }
    };
}

test("prepare linked application request with bounded CBOR", async t => {
    const f = await preparationFixture(t);

    const result = await f.prepare();

    assert.equal(
        result.status,
        "AWAITING_SIGNATURES"
    );

    assert.equal(
        result.atomicPreparation,
        true
    );

    assert.equal(
        f.coordinator.checkApplicationOperation(result),
        true
    );

    assert.deepEqual(
        f.validityCalls,
        [
            ["start", 90],
            ["end", 150]
        ]
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("reject preparation without linked application request", async t => {
    const f = await preparationFixture(t, {
        linkRequest: false
    });

    await assert.rejects(
        f.prepare(),
        /Application operation mismatch/
    );

    assert.equal(
        (await f.transactions.get("REG-001")).status,
        "DRAFT"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject transaction plan with wrong requested Supervisor", async t => {
    const f = await preparationFixture(t);

    f.plan.expectedState.datum.supervisor =
        supervisorB;

    await assert.rejects(
        f.prepare(),
        /Application operation mismatch/
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject incorrect completed transaction validity", async t => {
    const f = await preparationFixture(t);

    f.options.validUntilSlot = 151;

    await assert.rejects(
        f.prepare(),
        /Completed transaction validity mismatch/
    );

    assert.equal(
        (await f.transactions.get("REG-001")).status,
        "DRAFT"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("failed builder preserves linked draft for retry", async t => {
    const f = await preparationFixture(t);

    const originalBuild = f.options.build;

    f.options.build = async () => {
        throw new Error("Treasury funding unavailable");
    };

    await assert.rejects(
        f.prepare(),
        /Treasury funding unavailable/
    );

    assert.equal(
        (await f.transactions.get("REG-001")).status,
        "DRAFT"
    );

    assert.equal(
        f.registry.get("REG-001").status,
        "PENDING"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );

    f.options.build = originalBuild;

    const recovered = await f.prepare();

    assert.equal(
        recovered.status,
        "AWAITING_SIGNATURES"
    );
});

test("retry does not replace an already prepared transaction", async t => {
    const f = await preparationFixture(t);

    const first = await f.prepare();
    const second = await f.prepare();

    assert.deepEqual(first, second);

    assert.equal(f.getBuildCount(), 1);

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("reject retry when application authorization was revoked", async t => {
    const f = await preparationFixture(t);

    await f.prepare();

    f.active.delete(supervisorA);

    await assert.rejects(
        f.prepare(),
        /Existing operation no longer authorized/
    );

    // Do not silently release inputs of a
    // previously prepared transaction.

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});


test("retire only proven expired Registry initialization and preserve its history", async t => {
    const f = await fixture(t);
    f.request();
    const record = f.makeRecord();
    record.status = "READY_FOR_SUBMISSION";
    f.save(record);
    assert.throws(() => f.registry.retireExpired("REG-001"), /Verified transaction expiry/);
    record.status = "EXPIRED";
    record.expiryProof = {network: "preprod", transactionId: record.expectedTxId,
        blockHash: "aa".repeat(32), slot: 200, expirySlot: 100};
    record.expiredAt = "2026-12-13T00:00:00Z";
    record.reservationsReleasedAt = record.expiredAt;
    f.save(record);
    f.db.prepare("INSERT INTO gad_utxo_reservations VALUES (?, ?, ?, ?, ?)")
        .run(seed.transactionId, 0, "REG-001", "registry-seed", record.expiredAt);
    assert.throws(() => f.registry.retireExpired("REG-001"), /Verified transaction expiry/);
    f.db.prepare("DELETE FROM gad_utxo_reservations WHERE operation_id = ?").run("REG-001");
    assert.equal(f.registry.retireExpired("REG-001").status, "EXPIRED");
    assert.equal(f.registry.retireExpired("REG-001").status, "EXPIRED");
    assert.equal(f.registry.current(), null);
    await f.transactions.createDraft({operationId: "REG-003", operationType: "INITIALIZE_REGISTRY", subjectId: "GAD"});
    assert.equal(f.request({operationId: "REG-003"}).status, "PENDING");
    assert.deepEqual(f.registry.history().map(r => r.status), ["EXPIRED", "PENDING"]);
    assert.equal((await f.transactions.get("REG-001")).status, "EXPIRED");
});
