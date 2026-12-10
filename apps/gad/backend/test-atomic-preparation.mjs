import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createSqliteReservations
} from "./blockchain/reservations.mjs";

import {
    inspectTransactionInputs
} from "./blockchain/transaction-inputs.mjs";

const officer = "11".repeat(28);
const supervisor = "22".repeat(28);
const treasury = "33".repeat(28);

function ref(byte) {
    return {
        txHash: byte.repeat(32),
        outputIndex: 0
    };
}

function entry(byte, purpose) {
    return {
        reference: ref(byte),
        purpose
    };
}

// Synthetic transaction for offline tests.
// Empty outputs make this unsuitable for submission.

function unsignedTransaction({
    spending = ["41", "42"],
    collateral = ["43"],
    references = ["44"],
    signers = [officer, supervisor, treasury]
} = {}) {
    function inputs(items) {
        return (128 + items.length).toString(16) +
            items.map(byte =>
                "825820" + byte.repeat(32) + "00"
            ).join("");
    }

    const required =
        (128 + signers.length).toString(16) +
        signers.map(hash =>
            "581c" + hash
        ).join("");

    const body =
        "a6" +
        "00" + inputs(spending) +
        "0180" +
        "0200" +
        "0d" + inputs(collateral) +
        "0e" + required +
        "12" + inputs(references);

    return "84" + body + "a0f5f6";
}

function plan() {
    return {
        operationType: "ACCEPT_EVIDENCE",

        unsignedTx: unsignedTransaction(),

        requiredSigners: [
            officer,
            supervisor,
            treasury
        ],

        signerRoles: {
            initiator: officer,
            supervisor,
            treasury
        },

        expectedState: {
            version: 3n
        },

        previousState: {
            version: 2n
        },

        registryReference: ref("44"),

        reservationEntries: [
            entry("41", "evidence-state"),
            entry("42", "funding"),
            entry("43", "collateral"),
            entry("45", "funding")
        ]
    };
}

async function fixture(t) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const store = createSqliteTransactions(db);
    const reservations = createSqliteReservations(db);

    await store.createDraft({
        operationId: "OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "EV-001"
    });

    return {
        store,
        reservations,
        db,
        plan: plan()
    };
}

test("decode actual Cardano transaction inputs", () => {
    const actual = inspectTransactionInputs(
        unsignedTransaction()
    );

    assert.deepEqual(actual.spending, [
        ref("41"), ref("42")
    ]);

    assert.deepEqual(actual.collateral, [
        ref("43")
    ]);

    assert.deepEqual(actual.referenceInputs, [
        ref("44")
    ]);
});

test("prepare transaction and reserve actual inputs", async t => {
    const f = await fixture(t);

    const record = await f.store.prepareReserved(
        "OP-001", f.plan
    );

    assert.equal(
        record.status,
        "AWAITING_SIGNATURES"
    );

    assert.equal(record.atomicPreparation, true);

    assert.equal(
        record.signerRoles.initiator,
        officer
    );

    assert.equal(
        record.expectedState.version,
        "3"
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );

    assert.deepEqual(
        await f.store.get("OP-001"),
        record
    );
});

test("leave unused funding and reference inputs unreserved", async t => {
    const f = await fixture(t);

    await f.store.prepareReserved(
        "OP-001", f.plan
    );

    const hashes = (
        await f.reservations.list()
    ).map(row => row.txHash);

    assert.equal(
        hashes.includes(ref("45").txHash),
        false
    );

    assert.equal(
        hashes.includes(ref("44").txHash),
        false
    );
});

test("rollback preparation on reservation conflict", async t => {
    const f = await fixture(t);

    await f.reservations.reserve(
        "OTHER-OP",
        [entry("43", "collateral")]
    );

    await assert.rejects(
        f.store.prepareReserved(
            "OP-001", f.plan
        )
    );

    const record = await f.store.get("OP-001");

    assert.equal(record.status, "DRAFT");
    assert.equal(record.unsignedTx, null);

    const rows = await f.reservations.list();

    assert.equal(rows.length, 1);
    assert.equal(rows[0].operationId, "OTHER-OP");
});

test("reject an unexpected spending input", async t => {
    const f = await fixture(t);

    f.plan.unsignedTx = unsignedTransaction({
        spending: ["41", "99"]
    });

    await assert.rejects(
        f.store.prepareReserved("OP-001", f.plan),
        /Unexpected transaction input/
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject missing required evidence input", async t => {
    const f = await fixture(t);

    f.plan.unsignedTx = unsignedTransaction({
        spending: ["42"]
    });

    await assert.rejects(
        f.store.prepareReserved("OP-001", f.plan),
        /Required transaction input missing/
    );
});

test("reject incorrect Registry reference", async t => {
    const f = await fixture(t);

    f.plan.registryReference = ref("99");

    await assert.rejects(
        f.store.prepareReserved("OP-001", f.plan),
        /Unexpected Supervisor Registry reference/
    );
});

test("reject incorrect signer role mapping", async t => {
    const f = await fixture(t);

    f.plan.signerRoles.supervisor =
        "99".repeat(28);

    await assert.rejects(
        f.store.prepareReserved("OP-001", f.plan),
        /Signer role mismatch/
    );
});

test("prevent concurrent preparation of same operation", async t => {
    const f = await fixture(t);

    const results = await Promise.allSettled([
        f.store.prepareReserved("OP-001", f.plan),
        f.store.prepareReserved("OP-001", f.plan)
    ]);

    assert.equal(
        results.filter(
            result => result.status === "fulfilled"
        ).length,
        1
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("prevent competing operations sharing inputs", async t => {
    const f = await fixture(t);

    await f.store.createDraft({
        operationId: "OP-002",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "EV-002"
    });

    const results = await Promise.allSettled([
        f.store.prepareReserved("OP-001", f.plan),
        f.store.prepareReserved("OP-002", f.plan)
    ]);

    assert.equal(
        results.filter(
            result => result.status === "fulfilled"
        ).length,
        1
    );

    const records = await Promise.all([
        f.store.get("OP-001"),
        f.store.get("OP-002")
    ]);

    assert.equal(
        records.filter(
            record => record.status === "DRAFT"
        ).length,
        1
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("atomically prepare Registry initialization", async t => {
    const f = await fixture(t);

    await f.store.createDraft({
        operationId: "REG-001",
        operationType: "INITIALIZE_REGISTRY",
        subjectId: "GAD"
    });

    const record = await f.store.prepareReserved(
        "REG-001",
        {
            operationType: "INITIALIZE_REGISTRY",

            unsignedTx: unsignedTransaction({
                spending: ["51"],
                collateral: ["52"],
                references: [],
                signers: [officer, treasury]
            }),

            requiredSigners: [officer, treasury],

            signerRoles: {
                administrator: officer,
                treasury
            },

            expectedState: {
                supervisor,
                version: 0n
            },

            reservationEntries: [
                entry("51", "registry-seed"),
                entry("52", "collateral")
            ]
        }
    );

    assert.equal(
        record.status,
        "AWAITING_SIGNATURES"
    );

    assert.equal(record.requiredSigners.length, 2);

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

import {
    serializeSupervisorRegistryDatum,
    encodePlutusData
} from "@evitrace/blockchain-sdk";

async function confirmedFixture(t) {
    const f = await fixture(t);

    const operationId = "REG-FINALIZE-01";

    const datum = {
        supervisor,
        version: 0n
    };

    // Synthetic state for offline reconciliation tests.

    const address = "addr_test1registryfixture";
    const assetUnit = "61".repeat(60);

    await f.store.createDraft({
        operationId,
        operationType: "INITIALIZE_REGISTRY",
        subjectId: "GAD"
    });

    const prepared =
        await f.store.prepareReserved(
            operationId,
            {
                operationType: "INITIALIZE_REGISTRY",

                unsignedTx: unsignedTransaction({
                    spending: ["51"],
                    collateral: ["52"],
                    references: [],
                    signers: [officer, treasury]
                }),

                requiredSigners: [
                    officer, treasury
                ],

                signerRoles: {
                    administrator: officer,
                    treasury
                },

                expectedState: {
                    address,
                    assetUnit,
                    datum
                },

                reservationEntries: [
                    entry("51", "registry-seed"),
                    entry("52", "collateral")
                ]
            }
        );

    // Test-only database setup.
    // Production must use verified signatures and submit().

    const submitted = {
        ...prepared,
        status: "SUBMITTED",
        submittedTxId: prepared.expectedTxId
    };

    f.db.prepare(`
        UPDATE gad_cardano_operations
        SET status = ?, record = ?
        WHERE operation_id = ?
    `).run(
        submitted.status,
        JSON.stringify(submitted),
        operationId
    );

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
                address,

                amount: [
                    {
                        unit: "lovelace",
                        quantity: "3000000"
                    },
                    {
                        unit: assetUnit,
                        quantity: "1"
                    }
                ],

                plutusData: encodePlutusData(
                    serializeSupervisorRegistryDatum(
                        datum
                    )
                )
            }
        }]
    };

    const options = {
        observeTransaction: async () =>
            structuredClone(observation),

        minimumConfirmations: 3,

        checkApplicationApplied: async record =>
            record.operationId === operationId
    };

    const confirmed =
        await f.store.reconcile(
            operationId,
            options
        );

    assert.equal(
        confirmed.status,
        "CONFIRMED"
    );

    return {
        ...f,
        operationId,
        observation,
        options,

        finalize() {
            return f.store.finalizeConfirmed(
                operationId,
                options
            );
        },

        getRecord() {
            return f.store.get(operationId);
        }
    };
}

test("finalize confirmed operation and release reservations", async t => {
    const f = await confirmedFixture(t);

    const result = await f.finalize();

    assert.equal(result.status, "APPLIED");
    assert.ok(result.appliedAt);
    assert.ok(result.reservationsReleasedAt);

    assert.equal(
        (await f.reservations.list()).length,
        0
    );

    assert.ok(result.unsignedTx);
    assert.ok(result.expectedTxId);
    assert.ok(result.confirmedOutput);
});

test("retain reservations until application reconciliation", async t => {
    const f = await confirmedFixture(t);

    f.options.checkApplicationApplied =
        async () => false;

    await assert.rejects(
        f.finalize(),
        /Application reconciliation incomplete/
    );

    assert.equal(
        (await f.getRecord()).status,
        "CONFIRMED"
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("retain reservations if confirmation disappears", async t => {
    const f = await confirmedFixture(t);

    f.options.observeTransaction =
        async () => null;

    await assert.rejects(
        f.finalize(),
        /Blockchain confirmation unavailable/
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("retain reservations during provider outage", async t => {
    const f = await confirmedFixture(t);

    f.options.observeTransaction = async () => {
        throw new Error("Provider unavailable");
    };

    await assert.rejects(
        f.finalize(),
        /Provider unavailable/
    );

    assert.equal(
        (await f.getRecord()).status,
        "CONFIRMED"
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("reject finalization with insufficient confirmations", async t => {
    const f = await confirmedFixture(t);

    f.observation.confirmations = 1;

    await assert.rejects(
        f.finalize(),
        /Blockchain confirmation unavailable/
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("rollback release when a reservation is missing", async t => {
    const f = await confirmedFixture(t);

    f.db.prepare(`
        DELETE FROM gad_utxo_reservations
        WHERE tx_hash = ?
    `).run(ref("52").txHash);

    await assert.rejects(
        f.finalize(),
        /Reservation release mismatch/
    );

    assert.equal(
        (await f.getRecord()).status,
        "CONFIRMED"
    );

    assert.equal(
        (await f.reservations.list()).length,
        1
    );
});

test("rollback release when unexpected reservations exist", async t => {
    const f = await confirmedFixture(t);

    await f.reservations.reserve(
        f.operationId,
        [entry("99", "funding")]
    );

    await assert.rejects(
        f.finalize(),
        /Unexpected remaining reservation/
    );

    assert.equal(
        (await f.getRecord()).status,
        "CONFIRMED"
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("finalization preserves other operations' reservations", async t => {
    const f = await confirmedFixture(t);

    await f.reservations.reserve(
        "OTHER-OP",
        [entry("99", "funding")]
    );

    await f.finalize();

    const rows = await f.reservations.list();

    assert.equal(rows.length, 1);
    assert.equal(rows[0].operationId, "OTHER-OP");
});

test("repeated finalization remains idempotent", async t => {
    const f = await confirmedFixture(t);

    const first = await f.finalize();
    const second = await f.finalize();

    assert.deepEqual(first, second);

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("prevent finalization before blockchain confirmation", async t => {
    const f = await fixture(t);

    await f.store.prepareReserved(
        "OP-001",
        f.plan
    );

    await assert.rejects(
        f.store.finalizeConfirmed(
            "OP-001",
            {
                checkApplicationApplied: async () => true,
                observeTransaction: async () => null,
                minimumConfirmations: 3
            }
        ),
        /Confirmed operation required/
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

async function expiryFixture(
    t,
    { bounded = true } = {}
) {
    const f = await fixture(t);

    if (bounded) {
        // Add expiration slot 150 to the
        // existing synthetic CBOR fixture.

        const original = f.plan.unsignedTx;

        f.plan.unsignedTx = original
            .replace(/^84a6/, "84a7")
            .replace(
                "01800200",
                "01800200031896"
            );
    }

    const record =
        await f.store.prepareReserved(
            "OP-001",
            f.plan
        );

    const observation = {
        network: "preprod",
        stable: true,
        blockHash: "aa".repeat(32),
        slot: 1000,
        transactionId: record.expectedTxId,
        transactionStatus: "ABSENT",

        unspentRefs:
            record.reservationEntries.map(
                entry => entry.reference
            )
    };

    const options = {
        async readStableLedger(request) {
            assert.equal(
                request.transactionId,
                record.expectedTxId
            );

            assert.equal(
                request.expirySlot,
                150
            );

            return structuredClone(observation);
        }
    };

    return {
        ...f,
        record,
        observation,
        options,

        expire() {
            return f.store.expireReserved(
                "OP-001",
                options
            );
        }
    };
}

test("release verified expired transaction reservations", async t => {
    const f = await expiryFixture(t);

    const result = await f.expire();

    assert.equal(result.status, "EXPIRED");

    assert.equal(
        result.expiryProof.expirySlot,
        150
    );

    assert.equal(
        result.unsignedTx,
        f.record.unsignedTx
    );

    assert.equal(
        result.expectedTxId,
        f.record.expectedTxId
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("retain reservations before transaction expiration", async t => {
    const f = await expiryFixture(t);

    f.observation.slot = 149;

    await assert.rejects(
        f.expire(),
        /expiration not established/
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("reject uncertain transaction inclusion", async t => {
    const f = await expiryFixture(t);

    f.observation.transactionStatus = "UNKNOWN";

    await assert.rejects(
        f.expire(),
        /outcome remains uncertain/
    );
});

test("reject recovery when an original input is spent", async t => {
    const f = await expiryFixture(t);

    f.observation.unspentRefs.pop();

    await assert.rejects(
        f.expire(),
        /not verified unspent/
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("reject incorrect recovery network", async t => {
    const f = await expiryFixture(t);

    f.observation.network = "mainnet";

    await assert.rejects(
        f.expire(),
        /Incorrect recovery network/
    );
});

test("reject unstable ledger checkpoint", async t => {
    const f = await expiryFixture(t);

    f.observation.stable = false;

    await assert.rejects(
        f.expire(),
        /Stable ledger checkpoint required/
    );
});

test("retain expired reservations during provider outage", async t => {
    const f = await expiryFixture(t);

    f.options.readStableLedger = async () => {
        throw new Error("Provider unavailable");
    };

    await assert.rejects(
        f.expire(),
        /Provider unavailable/
    );

    assert.equal(
        (await f.store.get("OP-001")).status,
        "AWAITING_SIGNATURES"
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("reject recovery without a transaction expiration", async t => {
    const f = await expiryFixture(
        t,
        { bounded: false }
    );

    await assert.rejects(
        f.expire(),
        /no expiration slot/
    );
});

test("prevent expiration recovery of submitted transactions", async t => {
    const f = await expiryFixture(t);

    // Test-only setup of submission status.

    const submitted = {
        ...f.record,
        status: "SUBMITTED"
    };

    f.db.prepare(`
        UPDATE gad_cardano_operations
        SET status = ?, record = ?
        WHERE operation_id = ?
    `).run(
        submitted.status,
        JSON.stringify(submitted),
        "OP-001"
    );

    await assert.rejects(
        f.expire(),
        /cannot use expiration recovery/
    );

    assert.equal(
        (await f.reservations.list()).length,
        3
    );
});

test("reject observation of another transaction", async t => {
    const f = await expiryFixture(t);

    f.observation.transactionId =
        "bb".repeat(32);

    await assert.rejects(
        f.expire(),
        /Recovery transaction identity mismatch/
    );
});

test("expiration recovery remains idempotent", async t => {
    const f = await expiryFixture(t);

    const first = await f.expire();
    const second = await f.expire();

    assert.deepEqual(first, second);

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("concurrent expiration cannot release reservations twice", async t => {
    const f = await expiryFixture(t);

    const results = await Promise.allSettled([
        f.expire(),
        f.expire()
    ]);

    assert.ok(
        results.some(
            item => item.status === "fulfilled"
        )
    );

    assert.equal(
        (await f.store.get("OP-001")).status,
        "EXPIRED"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});
