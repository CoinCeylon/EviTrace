import test from "node:test";
import assert from "node:assert/strict";

import {
    createWalletIdentityService
} from "./blockchain/identity.mjs";

const session = {
    userId: "GAD-OFFICER-01",
    sessionId: "test-session-001"
};

const proof = {
    key: "a100",
    signature: "a200"
};

function fixture() {
    let time = 100000;

    const identity = {
        active: true,
        role: "officer",
        paymentKeyHash: "11".repeat(28),
        address:
            "addr_test1vqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygxrcya6"
    };

    const calls = [];

    let validProof = true;

    const service = createWalletIdentityService({
        clock: () => time,

        resolveIdentity: async () => ({
            ...identity
        }),

        verifyProof: async input => {
            calls.push(input);
            return validProof;
        }
    });

    return {
        service,
        identity,
        calls,

        advance(ms) {
            time += ms;
        },

        rejectProof() {
            validProof = false;
        }
    };
}

test("issue unique wallet authentication challenge", async () => {
    const f = fixture();

    const first = await f.service.issue(session);
    const second = await f.service.issue(session);

    assert.notEqual(
        first.challengeId,
        second.challengeId
    );

    const payload = JSON.parse(second.payload);

    assert.equal(payload.domain, "EviTrace-GAD");
    assert.equal(payload.purpose, "WALLET_OWNERSHIP");
    assert.equal(payload.userId, session.userId);

    assert.equal(
        Buffer.from(
            second.payloadHex, "hex"
        ).toString("utf8"),
        second.payload
    );

    assert.equal(
        payload.expiresAt - payload.issuedAt,
        120000
    );
});

test("verify challenge using authorized wallet identity", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    const result = await f.service.verify(session, {
        challengeId: challenge.challengeId,
        proof
    });

    assert.equal(result.userId, session.userId);

    assert.equal(
        result.paymentKeyHash,
        f.identity.paymentKeyHash
    );

    assert.equal(
        f.calls[0].payload,
        challenge.payload
    );

    assert.equal(
        f.calls[0].address,
        f.identity.address
    );
});

test("reject expired wallet challenge", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    f.advance(120001);

    await assert.rejects(
        f.service.verify(session, {
            challengeId: challenge.challengeId,
            proof
        }),
        /Wallet challenge expired/
    );

    assert.equal(f.calls.length, 0);
});

test("prevent wallet challenge replay", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    const input = {
        challengeId: challenge.challengeId,
        proof
    };

    await f.service.verify(session, input);

    await assert.rejects(
        f.service.verify(session, input),
        /Unknown or consumed/
    );

    assert.equal(f.calls.length, 1);
});

test("reject challenge from another login session", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    await assert.rejects(
        f.service.verify({
            ...session,
            sessionId: "different-session"
        }, {
            challengeId: challenge.challengeId,
            proof
        }),
        /session mismatch/
    );

    assert.equal(f.calls.length, 0);
});

test("reject challenge from another account", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    await assert.rejects(
        f.service.verify({
            ...session,
            userId: "GAD-OFFICER-02"
        }, {
            challengeId: challenge.challengeId,
            proof
        }),
        /session mismatch/
    );
});

test("reject inactive account", async () => {
    const f = fixture();
    f.identity.active = false;

    await assert.rejects(
        f.service.issue(session),
        /identity unavailable/
    );
});

test("prevent recipients requesting wallet authorization", async () => {
    const f = fixture();
    f.identity.role = "recipient";

    await assert.rejects(
        f.service.issue(session),
        /Role cannot authorize/
    );
});

test("reject mismatched payment key and address", async () => {
    const f = fixture();

    f.identity.paymentKeyHash = "22".repeat(28);

    await assert.rejects(
        f.service.issue(session)
    );
});

test("reject unsuccessful ownership proof", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    f.rejectProof();

    await assert.rejects(
        f.service.verify(session, {
            challengeId: challenge.challengeId,
            proof
        }),
        /Wallet ownership verification failed/
    );
});

test("consume failed challenge to prevent repeated attempts", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    f.rejectProof();

    const input = {
        challengeId: challenge.challengeId,
        proof
    };

    await assert.rejects(
        f.service.verify(session, input)
    );

    await assert.rejects(
        f.service.verify(session, input),
        /Unknown or consumed/
    );
});

test("reject changed account authorization", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    f.identity.role = "supervisor";

    await assert.rejects(
        f.service.verify(session, {
            challengeId: challenge.challengeId,
            proof
        }),
        /Authorized wallet identity changed/
    );
});

test("concurrent requests cannot reuse one challenge", async () => {
    const f = fixture();
    const challenge = await f.service.issue(session);

    const input = {
        challengeId: challenge.challengeId,
        proof
    };

    const results = await Promise.allSettled([
        f.service.verify(session, input),
        f.service.verify(session, input)
    ]);

    assert.equal(
        results.filter(
            result => result.status === "fulfilled"
        ).length,
        1
    );

    assert.equal(f.calls.length, 1);
});
