import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

const officer = "11".repeat(28);
const supervisor = "22".repeat(28);
const treasury = "33".repeat(28);

const signers = [officer, supervisor, treasury];
const txId = "aa".repeat(32);
const unsignedTx = "a100";

const witnessMap = {
    "01": officer,
    "02": supervisor,
    "03": treasury,
    "04": officer,
    "05": "44".repeat(28)
};

function fakeSdk() {
    function status(signedBy) {
        const missingSigners = signers.filter(
            hash => !signedBy.includes(hash)
        );

        return {
            transactionId: txId,
            requiredSigners: signers,
            signedBy,
            missingSigners,
            isComplete: missingSigners.length === 0
        };
    }

    return {
        getTransactionBodyHash(tx) {
            return ["a100", "a100ff"].includes(tx)
                ? txId
                : "bb".repeat(32);
        },

        async verifyRequiredSignatures() {
            return status([]);
        },

        async mergeTransactionWitnesses(tx, witnesses) {
            assert.equal(tx, unsignedTx);

            const hashes = witnesses.map(witness => {
                if (!witnessMap[witness]) {
                    throw new Error("Invalid cryptographic witness");
                }

                return witnessMap[witness];
            });

            return {
                ...status([...new Set(hashes)]),
                transactionCbor: "a100ff"
            };
        }
    };
}

async function fixture(t, sdk = fakeSdk()) {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    const store = createSqliteTransactions(db, sdk);

    await store.createDraft({
        operationId: "OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "EV-001"
    });

    await store.prepare("OP-001", {
        unsignedTx,
        requiredSigners: signers,
        expectedState: {
            custodian: treasury,
            version: 2n
        }
    });

    return store;
}

function add(store, expectedSigner, witnessCbor) {
    return store.addWitness("OP-001", {
        expectedSigner,
        witnessCbor
    });
}

test("record first verified partial signature", async t => {
    const store = await fixture(t);

    const result = await add(store, officer, "01");

    assert.equal(result.status, "AWAITING_SIGNATURES");
    assert.equal(result.collectedWitnesses.length, 1);
    assert.deepEqual(
        result.missingSigners,
        [supervisor, treasury]
    );
});

test("all three signatures make transaction ready", async t => {
    const store = await fixture(t);

    await add(store, officer, "01");
    await add(store, supervisor, "02");

    const result = await add(store, treasury, "03");

    assert.equal(result.status, "READY_FOR_SUBMISSION");
    assert.equal(result.collectedWitnesses.length, 3);
    assert.deepEqual(result.missingSigners, []);
    assert.equal(result.unsignedTx, unsignedTx);
    assert.equal(result.expectedTxId, txId);
});

test("reject signer not required by transaction", async t => {
    const store = await fixture(t);

    await assert.rejects(
        add(store, "44".repeat(28), "05"),
        /Signer is not required/
    );
});

test("reject witness from wrong wallet", async t => {
    const store = await fixture(t);

    await assert.rejects(
        add(store, officer, "02"),
        /Unexpected witness signer/
    );

    assert.equal(
        (await store.get("OP-001"))
            .collectedWitnesses.length,
        0
    );
});

test("reject invalid cryptographic witness", async t => {
    const store = await fixture(t);

    await assert.rejects(
        add(store, officer, "ff"),
        /Invalid cryptographic witness/
    );
});

test("reject malformed witness encoding", async t => {
    const store = await fixture(t);

    await assert.rejects(
        add(store, officer, "not-cbor"),
        /Invalid witness CBOR/
    );
});

test("identical repeated witness is idempotent", async t => {
    const store = await fixture(t);

    const first = await add(store, officer, "01");
    const second = await add(store, officer, "01");

    assert.deepEqual(first, second);
});

test("prevent duplicate approval with different witness", async t => {
    const store = await fixture(t);

    await add(store, officer, "01");

    await assert.rejects(
        add(store, officer, "04"),
        /Signer already approved/
    );
});

test("reject changed transaction body after merging", async t => {
    const sdk = fakeSdk();
    const merge = sdk.mergeTransactionWitnesses;

    sdk.mergeTransactionWitnesses =
        async (...args) => ({
            ...await merge(...args),
            transactionCbor: "a200"
        });

    const store = await fixture(t, sdk);

    await assert.rejects(
        add(store, officer, "01"),
        /Merged transaction body changed/
    );

    assert.equal(
        (await store.get("OP-001"))
            .collectedWitnesses.length,
        0
    );
});

test("concurrent signatures are not lost", async t => {
    const store = await fixture(t);

    await Promise.all([
        add(store, officer, "01"),
        add(store, supervisor, "02"),
        add(store, treasury, "03")
    ]);

    const result = await store.get("OP-001");

    assert.equal(result.status, "READY_FOR_SUBMISSION");
    assert.equal(result.collectedWitnesses.length, 3);
});

test("reject witness for a different transaction", async t => {
    const sdk = fakeSdk();
    const merge = sdk.mergeTransactionWitnesses;

    sdk.mergeTransactionWitnesses =
        async (...args) => ({
            ...await merge(...args),
            transactionId: "cc".repeat(32)
        });

    const store = await fixture(t, sdk);

    await assert.rejects(
        add(store, officer, "01"),
        /Transaction identity mismatch/
    );
});
