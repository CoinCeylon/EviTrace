import test from "node:test";
import assert from "node:assert/strict";

import {
    generateKeyPairSync,
    sign,
} from "node:crypto";

import {
    Crypto,
} from "@meshsdk/core-cst";

import {
    getTransactionBodyHash,
    verifyRequiredSignatures,
    mergeTransactionWitnesses,
    submitSignedTransaction,
} from "../dist/index.js";

await Crypto.ready();

// Test signing identities

function createSigner() {
    const { publicKey, privateKey } =
        generateKeyPairSync("ed25519");

    const publicKeyHex = publicKey
        .export({
            type: "spki",
            format: "der",
        })
        .subarray(-32)
        .toString("hex");

    const keyHash =
        Crypto.Ed25519PublicKey
            .fromHex(publicKeyHex)
            .hash()
            .hex();

    return {
        publicKeyHex,
        privateKey,
        keyHash,
    };
}

const OFFICER = createSigner();
const SUPERVISOR = createSigner();
const TREASURY = createSigner();

// Synthetic transaction CBOR

function createUnsignedTransaction(fee = "00") {

    // Minimal synthetic transaction body:
    // 0 = inputs
    // 1 = outputs
    // 2 = fee
    // 14 = required signers
    //
    // Used only for serialization/signature testing.
    // This is not a ledger-submittable transaction.

    const body =
        "a4" +
        "0080" +
        "0180" +
        "02" + fee +
        "0e83" +
        "581c" + OFFICER.keyHash +
        "581c" + SUPERVISOR.keyHash +
        "581c" + TREASURY.keyHash;

    // Transaction:
    // [body, witnessSet, isValid, auxiliaryData]

    return "84" + body + "a0" + "f5" + "f6";
}

// Create CIP-30-style partial witness sets

function createPartialWitness(
    signer,
    transactionCbor
) {
    const transactionId =
        getTransactionBodyHash(transactionCbor);

    const signature = sign(
        null,
        Buffer.from(transactionId, "hex"),
        signer.privateKey
    ).toString("hex");

    // Witness set:
    // { 0: [[publicKey, signature]] }

    return (
        "a10081825820" +
        signer.publicKeyHex +
        "5840" +
        signature
    );
}

// Transaction signing tests

test("Identify missing transaction signatures", async () => {
    const unsignedTx = createUnsignedTransaction();

    const status = await verifyRequiredSignatures(
        unsignedTx
    );

    assert.equal(status.isComplete, false);
    assert.equal(status.signedBy.length, 0);
    assert.equal(status.missingSigners.length, 3);
});

test("Merge a partial signature", async () => {
    const unsignedTx = createUnsignedTransaction();

    const witness = createPartialWitness(
        OFFICER,
        unsignedTx
    );

    const result = await mergeTransactionWitnesses(
        unsignedTx,
        [witness]
    );

    assert.equal(result.isComplete, false);
    assert.equal(result.missingSigners.length, 2);

    assert.deepEqual(result.signedBy, [
        OFFICER.keyHash,
    ]);

    assert.equal(
        getTransactionBodyHash(
            result.transactionCbor
        ),
        getTransactionBodyHash(unsignedTx)
    );
});

test("Merge all required signatures", async () => {
    const unsignedTx = createUnsignedTransaction();

    const witnesses = [
        createPartialWitness(OFFICER, unsignedTx),
        createPartialWitness(SUPERVISOR, unsignedTx),
        createPartialWitness(TREASURY, unsignedTx),
    ];

    const result = await mergeTransactionWitnesses(
        unsignedTx,
        witnesses
    );

    assert.equal(result.isComplete, true);
    assert.equal(result.missingSigners.length, 0);
    assert.equal(result.signedBy.length, 3);

    assert.equal(
        getTransactionBodyHash(
            result.transactionCbor
        ),
        getTransactionBodyHash(unsignedTx)
    );
});

test("Deduplicate repeated witnesses", async () => {
    const unsignedTx = createUnsignedTransaction();

    const witness = createPartialWitness(
        OFFICER,
        unsignedTx
    );

    const result = await mergeTransactionWitnesses(
        unsignedTx,
        [witness, witness]
    );

    assert.equal(result.signedBy.length, 1);
    assert.equal(result.missingSigners.length, 2);
});

test("Reject signature for a different transaction", async () => {
    const originalTx = createUnsignedTransaction("00");
    const modifiedTx = createUnsignedTransaction("01");

    const witness = createPartialWitness(
        OFFICER,
        modifiedTx
    );

    await assert.rejects(
        () => mergeTransactionWitnesses(
            originalTx,
            [witness]
        ),
        /Invalid transaction signature/
    );
});

test("Reject submission with missing signatures", async () => {
    const unsignedTx = createUnsignedTransaction();

    let submitted = false;

    const provider = {
        async submitTx() {
            submitted = true;
            return "unexpected";
        },
    };

    await assert.rejects(
        () => submitSignedTransaction(
            provider,
            unsignedTx,
            getTransactionBodyHash(unsignedTx)
        ),
        /Missing required signatures/
    );

    assert.equal(submitted, false);
});

test("Submit transaction with all required signatures", async () => {
    const unsignedTx = createUnsignedTransaction();

    const witnesses = [
        createPartialWitness(OFFICER, unsignedTx),
        createPartialWitness(SUPERVISOR, unsignedTx),
        createPartialWitness(TREASURY, unsignedTx),
    ];

    const signed = await mergeTransactionWitnesses(
        unsignedTx,
        witnesses
    );

    const transactionId =
        getTransactionBodyHash(unsignedTx);

    const provider = {
        async submitTx(transactionCbor) {
            assert.equal(
                transactionCbor,
                signed.transactionCbor
            );

            return transactionId;
        },
    };

    const result = await submitSignedTransaction(
        provider,
        signed.transactionCbor,
        transactionId
    );

    assert.equal(result, transactionId);
});