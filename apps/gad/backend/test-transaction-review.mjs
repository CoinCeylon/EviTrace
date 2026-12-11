import test from "node:test";
import assert from "node:assert/strict";

import {
    getTransactionBodyHash
} from "@evitrace/blockchain-sdk";

import {
    createTransactionReview
} from "./blockchain/transaction-review.mjs";

// Synthetic CBOR fixture.
// No real funds or spendable inputs.
//
// One input, one output, 200000 lovelace fee,
// validity interval from slot 90 to slot 150.

const unsignedTx =
    "84a5" +
    "0081825820" + "11".repeat(32) + "00" +
    "018182581d60" + "22".repeat(28) +
    "1a001e8480" +
    "021a00030d40" +
    "031896" +
    "08185a" +
    "a0f5f6";

async function fixture() {
    return {
        atomicPreparation: true,
        unsignedTx,

        expectedTxId:
            await getTransactionBodyHash(unsignedTx),

        previousState: {
            version: "0"
        },

        expectedState: {
            version: "1"
        }
    };
}

test("Extract actual transaction fee", async () => {
    const result =
        await createTransactionReview(await fixture());

    assert.equal(
        result.feeLovelace,
        "200000"
    );
});

test("Extract actual validity interval", async () => {
    const result =
        await createTransactionReview(await fixture());

    assert.deepEqual(result.validity, {
        validFromSlot: "90",
        validUntilSlot: "150"
    });
});

test("Decode original inputs and outputs", async () => {
    const result =
        await createTransactionReview(await fixture());

    assert.equal(
        result.transactionBody.inputs.length,
        1
    );

    assert.equal(
        result.transactionBody.outputs.length,
        1
    );

    assert.equal(
        result.transactionBody.outputs[0].value.coins,
        "2000000"
    );

    console.log(
        "Decoded review:",
        JSON.stringify(result, null, 2)
    );
});

test("Preserve intended state transition", async () => {
    const result =
        await createTransactionReview(await fixture());

    assert.equal(result.previousState.version, "0");
    assert.equal(result.expectedState.version, "1");
});

test("Reject incorrect transaction identity", async () => {
    const record = await fixture();

    record.expectedTxId = "ff".repeat(32);

    await assert.rejects(
        createTransactionReview(record),
        /identity mismatch/
    );
});

test("Reject unprepared transaction", async () => {
    const record = await fixture();

    record.atomicPreparation = false;

    await assert.rejects(
        createTransactionReview(record),
        /Prepared transaction required/
    );
});

test("Reject malformed transaction encoding", async () => {
    const record = await fixture();

    record.unsignedTx = "invalid";

    await assert.rejects(
        createTransactionReview(record)
    );
});
