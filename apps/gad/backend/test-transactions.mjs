import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

const signers = [
    "11".repeat(28),
    "22".repeat(28),
    "33".repeat(28)
];

// Synthetic transaction data for coordination tests only.
function fakeSdk() {
    const hash = tx =>
        createHash("sha256")
            .update(tx)
            .digest("hex");

    return {
        getTransactionBodyHash: hash,

        async verifyRequiredSignatures(tx) {
            return {
                transactionId: hash(tx),
                requiredSigners: signers,
                signedBy: [],
                missingSigners: signers,
                isComplete: false
            };
        }
    };
}

const draft = {
    operationId: "OP-001",
    operationType: "ACCEPT_EVIDENCE",
    subjectId: "EV-001"
};

const prepared = {
    unsignedTx: "a100",
    requiredSigners: signers,
    expectedState: {
        custodian: "33".repeat(28),
        pendingRecipient: null,
        version: 2n
    }
};

function fixture(t, sdk = fakeSdk()) {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    return createSqliteTransactions(db, sdk);
}

test("create and retrieve persistent draft", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    const record = await store.get("OP-001");

    assert.equal(record.status, "DRAFT");
    assert.equal(record.unsignedTx, null);
});

test("repeated draft request is idempotent", async t => {
    const store = fixture(t);

    const first = await store.createDraft(draft);
    const second = await store.createDraft(draft);

    assert.deepEqual(first, second);
});

test("reject conflicting operation identifier", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    await assert.rejects(
        store.createDraft({
            ...draft,
            subjectId: "EV-002"
        }),
        /Operation ID conflict/
    );
});

test("persist original unsigned transaction", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    const record = await store.prepare(
        "OP-001",
        prepared
    );

    assert.equal(record.status, "AWAITING_SIGNATURES");
    assert.equal(record.unsignedTx, prepared.unsignedTx);
    assert.equal(record.expectedTxId.length, 64);
    assert.deepEqual(record.requiredSigners, signers);

    // BigInt is stored as a decimal string.
    assert.equal(record.expectedState.version, "2");
});

test("prevent replacement of prepared transaction", async t => {
    const store = fixture(t);

    await store.createDraft(draft);
    await store.prepare("OP-001", prepared);

    await assert.rejects(
        store.prepare("OP-001", {
            ...prepared,
            unsignedTx: "a200"
        }),
        /Operation is not a draft/
    );

    assert.equal(
        (await store.get("OP-001")).unsignedTx,
        prepared.unsignedTx
    );
});

test("reject signer mismatch", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    await assert.rejects(
        store.prepare("OP-001", {
            ...prepared,
            requiredSigners: [
                signers[0],
                signers[1],
                "44".repeat(28)
            ]
        }),
        /Transaction signer mismatch/
    );

    assert.equal(
        (await store.get("OP-001")).status,
        "DRAFT"
    );
});

test("reject already signed transaction", async t => {
    const sdk = fakeSdk();
    const verify = sdk.verifyRequiredSignatures;

    sdk.verifyRequiredSignatures = async tx => ({
        ...await verify(tx),
        signedBy: [signers[0]]
    });

    const store = fixture(t, sdk);

    await store.createDraft(draft);

    await assert.rejects(
        store.prepare("OP-001", prepared),
        /Expected an unsigned transaction/
    );
});

test("only one concurrent preparation can succeed", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    const results = await Promise.allSettled([
        store.prepare("OP-001", prepared),
        store.prepare("OP-001", {
            ...prepared,
            unsignedTx: "a200"
        })
    ]);

    assert.equal(
        results.filter(r => r.status === "fulfilled").length,
        1
    );

    assert.equal(
        results.filter(r => r.status === "rejected").length,
        1
    );
});

test("prepared transaction survives database restart", async () => {
    const dir = mkdtempSync(
        join(tmpdir(), "gad-tx-")
    );

    const file = join(dir, "test.sqlite");

    try {
        const first = new DatabaseSync(file);

        try {
            const store = createSqliteTransactions(
                first, fakeSdk()
            );

            await store.createDraft(draft);
            await store.prepare("OP-001", prepared);
        } finally {
            first.close();
        }

        const second = new DatabaseSync(file);

        try {
            const store = createSqliteTransactions(
                second, fakeSdk()
            );

            const record = await store.get("OP-001");

            assert.equal(
                record.status,
                "AWAITING_SIGNATURES"
            );

            assert.equal(
                record.unsignedTx,
                prepared.unsignedTx
            );
        } finally {
            second.close();
        }
    } finally {
        rmSync(dir, {
            recursive: true,
            force: true
        });
    }
});

test("reject incorrect signer count", async t => {
    const store = fixture(t);

    await store.createDraft(draft);

    await assert.rejects(
        store.prepare("OP-001", {
            ...prepared,
            requiredSigners: signers.slice(0, 2)
        }),
        /Incorrect number of required signers/
    );
});
