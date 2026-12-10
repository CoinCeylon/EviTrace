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
