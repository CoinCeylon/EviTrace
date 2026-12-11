import test from "node:test";
import assert from "node:assert/strict";

import {
    decodeRegisteredAddress,
    readPaymentKey,
    connectTestnetWallet,
    verifyRegisteredWallet
} from "../src/cardanoWallet.ts";

const address =
    "addr_test1qrqhf50h0yuvug588xddfl9n72cga58sgs7k3ctnvdtw28eyn96yym9z280uu7xmgpz5026t49fy7p6gs7frdx97mazq3xwen2";

const keyHash =
    "c174d1f77938ce2287399ad4fcb3f2b08ed0f0443d68e1736356e51f";

const hex = decodeRegisteredAddress(address);

function fixture() {
    const calls = [];

    const challenge = {
        challengeId: "a".repeat(64),
        address,
        paymentKeyHash: keyHash,
        payloadHex: "48656c6c6f",
        expiresAt: Date.now() + 120000
    };

    const grant = {
        verified: true,
        userId: "GAD-OFFICER-01",
        role: "officer",
        address,
        paymentKeyHash: keyHash,
        verifiedAt: Date.now(),
        expiresAt: Date.now() + 600000
    };

    const wallet = {
        getNetworkId: async () => 0,
        getChangeAddress: async () => hex,

        signData: async (addressHex, payload) => {
            calls.push("signData");

            assert.equal(addressHex, hex);
            assert.equal(payload, challenge.payloadHex);

            return {
                key: "ab",
                signature: "cd"
            };
        }
    };

    const provider = {
        enable: async () => wallet
    };

    const api = async (path, body) => {
        calls.push(path);

        if (path === "/cardano/wallet/challenge") {
            assert.deepEqual(body, {});
            return challenge;
        }

        if (path === "/cardano/wallet/verify") {
            assert.deepEqual(body, {
                challengeId: challenge.challengeId,
                proof: {
                    key: "ab",
                    signature: "cd"
                }
            });

            return grant;
        }

        throw new Error("Unexpected endpoint");
    };

    return {
        calls,
        wallet,
        provider,
        api,
        challenge,
        grant
    };
}

test("Decode registered Officer address", () => {
    assert.equal(hex.length, 114);
    assert.equal(readPaymentKey(hex), keyHash);
});

test("Reject corrupted address checksum", () => {
    assert.throws(() =>
        decodeRegisteredAddress(
            address.slice(0, -1) + "q"
        )
    );
});

test("Reject invalid address bytes", () => {
    assert.throws(() => readPaymentKey("00"));
    assert.throws(() => readPaymentKey("not-hex"));
});

test("Reject mainnet wallet", async () => {
    const f = fixture();

    f.wallet.getNetworkId = async () => 1;

    await assert.rejects(
        connectTestnetWallet(f.provider),
        /testnet/
    );
});

test("Complete registered wallet verification", async () => {
    const f = fixture();

    const result = await verifyRegisteredWallet(
        f.api,
        f.provider
    );

    assert.equal(result.verified, true);
    assert.equal(result.paymentKeyHash, keyHash);

    assert.deepEqual(f.calls, [
        "/cardano/wallet/challenge",
        "signData",
        "/cardano/wallet/verify"
    ]);
});

test("Reject wrong wallet before signing", async () => {
    const f = fixture();

    f.wallet.getChangeAddress = async () =>
        "00" + "ff".repeat(56);

    await assert.rejects(
        verifyRegisteredWallet(f.api, f.provider),
        /Wrong wallet/
    );

    assert.equal(
        f.calls.includes("signData"),
        false
    );
});

test("Reject expired challenge", async () => {
    const f = fixture();

    f.challenge.expiresAt = Date.now() - 1000;

    await assert.rejects(
        verifyRegisteredWallet(f.api, f.provider),
        /expired/
    );

    assert.equal(
        f.calls.includes("signData"),
        false
    );
});

test("Reject mismatched server identity", async () => {
    const f = fixture();

    f.challenge.paymentKeyHash = "ff".repeat(28);

    await assert.rejects(
        verifyRegisteredWallet(f.api, f.provider),
        /identity mismatch/
    );
});

test("Reject invalid verification response", async () => {
    const f = fixture();

    f.grant.paymentKeyHash = "ff".repeat(28);

    await assert.rejects(
        verifyRegisteredWallet(f.api, f.provider),
        /response is invalid/
    );
});
