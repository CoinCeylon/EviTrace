import test from "node:test";
import assert from "node:assert/strict";

import {
    decodeRegisteredAddress,
    readPaymentKey,
    signReviewedOperation
} from "../src/cardanoWallet.ts";

const address =
    "addr_test1qrqhf50h0yuvug588xddfl9n72cga58sgs7k3ctnvdtw28eyn96yym9z280uu7xmgpz5026t49fy7p6gs7frdx97mazq3xwen2";

const hex = decodeRegisteredAddress(address);
const paymentKeyHash = readPaymentKey(hex);

function fixture() {
    const calls = [];

    const account = {
        user: "GAD-OFFICER-01",
        role: "officer",
        exp: Date.now() + 1800000
    };

    const operation = {
        operationId: "OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "TR-001",
        status: "AWAITING_SIGNATURES",
        transactionId: "a".repeat(64),
        signatureCount: 0,
        requiredSignatureCount: 3,
        nextSigner: "officer",
        canSign: true,
        approvals: [
            { role: "officer", signed: false },
            { role: "supervisor", signed: false },
            { role: "treasurer", signed: false }
        ],
        unsignedTx: "84abcd"
    };

    operation.review = {
        transactionId: operation.transactionId, feeLovelace: "200000",
        validity: { validFromSlot: "90", validUntilSlot: "150" },
        transactionBody: { inputs: [], outputs: [] }, previousState: null,
        expectedState: { version: "1" }
    };
    const serverOperation =
        structuredClone(operation);

    const wallet = {
        getNetworkId: async () => 0,
        getChangeAddress: async () => hex,

        signData: async () => {
            calls.push("signData");
            return { key: "ab", signature: "cd" };
        },

        signTx: async (transaction, partial) => {
            calls.push("signTx");

            assert.equal(
                transaction,
                operation.unsignedTx
            );

            assert.equal(partial, true);

            return "a10080";
        }
    };

    const provider = {
        enable: async () => wallet
    };

    const api = async (path, body) => {
        calls.push(path);

        if (path.endsWith("/challenge")) {
            return {
                challengeId: "b".repeat(64),
                address,
                paymentKeyHash,
                payloadHex: "48656c6c6f",
                expiresAt: Date.now() + 120000
            };
        }

        if (path.endsWith("/verify")) {
            return {
                verified: true,
                userId: account.user,
                role: account.role,
                address,
                paymentKeyHash,
                verifiedAt: Date.now(),
                expiresAt: Date.now() + 600000
            };
        }

        if (path === "/cardano/operations/OP-001") {
            return structuredClone(serverOperation);
        }

        if (path.endsWith("/witness")) {
            assert.deepEqual(body, {
                witnessCbor: "a10080"
            });

            return {
                operationId: "OP-001",
                status: "AWAITING_SIGNATURES",
                signatureCount: 1
            };
        }

        throw new Error("Unexpected endpoint");
    };

    return {
        calls,
        account,
        operation,
        serverOperation,
        wallet,
        provider,
        api
    };
}

function sign(f) {
    return signReviewedOperation(
        f.api,
        f.operation,
        f.account,
        f.provider
    );
}

test("Sign exact reviewed transaction in partial mode", async () => {
    const f = fixture();

    const result = await sign(f);

    assert.equal(result.signatureCount, 1);

    assert.deepEqual(f.calls, [
        "/cardano/wallet/challenge",
        "signData",
        "/cardano/wallet/verify",
        "/cardano/operations/OP-001",
        "signTx",
        "/cardano/operations/OP-001",
        "/cardano/operations/OP-001/witness"
    ]);
});

test("Block operation not awaiting this signer", async () => {
    const f = fixture();

    f.operation.nextSigner = "supervisor";

    await assert.rejects(sign(f), /awaiting/);

    assert.equal(f.calls.length, 0);
});

test("Reject wrong wallet", async () => {
    const f = fixture();

    f.wallet.getChangeAddress = async () =>
        "00" + "ff".repeat(56);

    await assert.rejects(sign(f), /Wrong wallet/);

    assert.equal(f.calls.includes("signTx"), false);
});

test("Reject transaction changed since review", async () => {
    const f = fixture();

    f.serverOperation.transactionId =
        "f".repeat(64);

    await assert.rejects(sign(f), /Operation changed/);

    assert.equal(f.calls.includes("signTx"), false);
});

test("Reject revoked signing permission", async () => {
    const f = fixture();

    f.serverOperation.canSign = false;

    await assert.rejects(sign(f), /awaiting/);

    assert.equal(f.calls.includes("signTx"), false);
});

test("Reject malformed partial witness", async () => {
    const f = fixture();

    f.wallet.signTx = async () => "invalid";

    await assert.rejects(sign(f), /witness encoding/);

    assert.equal(
        f.calls.some(x => x.endsWith("/witness")),
        false
    );
});

test("Reject wallet changed during signing", async () => {
    const f = fixture();

    f.wallet.signTx = async () => {
        f.wallet.getChangeAddress = async () =>
            "00" + "ff".repeat(56);

        return "a10080";
    };

    await assert.rejects(sign(f), /wallet changed/);

    assert.equal(
        f.calls.some(x => x.endsWith("/witness")),
        false
    );
});

test("Reject operation changed during signing", async () => {
    const f = fixture();

    f.wallet.signTx = async () => {
        f.serverOperation.unsignedTx = "84ffff";
        return "a10080";
    };

    await assert.rejects(sign(f), /Operation changed/);

    assert.equal(
        f.calls.some(x => x.endsWith("/witness")),
        false
    );
});

test("Reject expired account session", async () => {
    const f = fixture();

    f.account.exp = Date.now() - 1000;

    await assert.rejects(sign(f), /session expired/);

    assert.equal(f.calls.length, 0);
});

test("Reject changed review details", async () => {
    const f = fixture();
    f.serverOperation.review.feeLovelace = "999999";
    await assert.rejects(sign(f), /Operation changed/);
    assert.equal(f.calls.includes("signTx"), false);
});
test("Reject missing review", async () => {
    const f = fixture();
    delete f.operation.review;
    await assert.rejects(sign(f), /reviewed transaction details/);
    assert.equal(f.calls.length, 0);
});
