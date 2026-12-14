import { randomBytes } from "node:crypto";

import {
    assertTreasuryAddress
} from "@evitrace/blockchain-sdk";

const allowedRoles = new Set([
    "officer",
    "examiner",
    "supervisor",
    "admin",
    "treasurer"
]);

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

export function createWalletIdentityService({
    resolveIdentity,
    verifyProof,
    clock = Date.now,
    ttlMs = 120000,
    maxChallenges = 1000
}) {
    requireThat(
        typeof resolveIdentity === "function" &&
        typeof verifyProof === "function",
        "Wallet identity dependencies required"
    );

    requireThat(
        Number.isSafeInteger(ttlMs) &&
        ttlMs > 0 &&
        ttlMs <= 300000,
        "Invalid challenge lifetime"
    );

    requireThat(
        Number.isSafeInteger(maxChallenges) &&
        maxChallenges > 0,
        "Invalid challenge capacity"
    );

    const challenges = new Map();

    function validateSession(session) {
        requireThat(
            typeof session?.userId === "string" &&
            session.userId.length > 0 &&
            typeof session?.sessionId === "string" &&
            session.sessionId.length > 0,
            "Authenticated session required"
        );
    }

    async function authorizedIdentity(session) {
        validateSession(session);

        // Must resolve from trusted backend state,
        // never from frontend-supplied role information.

        const identity = await resolveIdentity({
            userId: session.userId,
            sessionId: session.sessionId
        });

        requireThat(
            identity?.active === true,
            "Account or wallet identity unavailable"
        );

        requireThat(
            allowedRoles.has(identity.role),
            "Role cannot authorize wallet operations"
        );

        requireThat(
            typeof identity.paymentKeyHash === "string" &&
            /^[a-f0-9]{56}$/.test(identity.paymentKeyHash),
            "Invalid authorized payment key hash"
        );

        requireThat(
            typeof identity.address === "string" &&
            identity.address.startsWith("addr_test1"),
            "Cardano testnet payment address required"
        );

        // Reuse the SDK's address-to-payment-key
        // ownership validation utility.

        assertTreasuryAddress(
            identity.address,
            identity.paymentKeyHash
        );

        return {
            role: identity.role,
            address: identity.address,
            paymentKeyHash: identity.paymentKeyHash
        };
    }

    function removeExpired() {
        const now = clock();

        for (const [id, record] of challenges) {
            if (record.expiresAt <= now) {
                challenges.delete(id);
            }
        }
    }

    async function issue(session) {
        const identity =
            await authorizedIdentity(session);

        removeExpired();

        // Only one outstanding challenge per session.

        for (const [id, record] of challenges) {
            if (
                record.sessionId === session.sessionId &&
                record.userId === session.userId
            ) {
                challenges.delete(id);
            }
        }

        requireThat(
            challenges.size < maxChallenges,
            "Wallet challenge capacity reached"
        );

        const challengeId =
            randomBytes(32).toString("hex");

        const issuedAt = clock();
        const expiresAt = issuedAt + ttlMs;

        const payload = JSON.stringify({
            domain: "EviTrace-GAD",
            purpose: "WALLET_OWNERSHIP",
            network: "preprod",
            userId: session.userId,
            ...identity,
            nonce: challengeId,
            issuedAt,
            expiresAt
        });

        const record = {
            challengeId,
            userId: session.userId,
            sessionId: session.sessionId,
            identity,
            payload,
            expiresAt
        };

        challenges.set(challengeId, record);

        return {
            challengeId,
            address: identity.address,
            paymentKeyHash: identity.paymentKeyHash,
            payload,
            payloadHex:
                Buffer.from(payload, "utf8").toString("hex"),
            expiresAt
        };
    }

    async function verify(session, {
        challengeId,
        proof
    } = {}) {
        validateSession(session);

        const record = challenges.get(challengeId);

        requireThat(
            record,
            "Unknown or consumed wallet challenge"
        );

        requireThat(
            record.userId === session.userId &&
            record.sessionId === session.sessionId,
            "Wallet challenge session mismatch"
        );

        // Consume before any asynchronous verification.
        // Concurrent requests cannot reuse this challenge.

        challenges.delete(challengeId);

        requireThat(
            record.expiresAt > clock(),
            "Wallet challenge expired"
        );

        for (const value of [
            proof?.key,
            proof?.signature
        ]) {
            requireThat(
                typeof value === "string" &&
                value.length <= 32768 &&
                /^(?:[a-fA-F0-9]{2})+$/.test(value),
                "Invalid wallet proof encoding"
            );
        }

        const current =
            await authorizedIdentity(session);

        requireThat(
            JSON.stringify(current) ===
                JSON.stringify(record.identity),
            "Authorized wallet identity changed"
        );

        const verified = await verifyProof({
            payload: record.payload,
            payloadHex:
                Buffer.from(
                    record.payload, "utf8"
                ).toString("hex"),
            address: current.address,
            paymentKeyHash: current.paymentKeyHash,
            proof: {
                key: proof.key,
                signature: proof.signature
            }
        });

        requireThat(
            verified === true,
            "Wallet ownership verification failed"
        );

        const latest =
            await authorizedIdentity(session);

        requireThat(
            JSON.stringify(latest) ===
                JSON.stringify(record.identity),
            "Authorized wallet identity changed"
        );

        requireThat(
            record.expiresAt > clock(),
            "Wallet challenge expired"
        );

        return {
            userId: session.userId,
            role: latest.role,
            address: latest.address,
            paymentKeyHash: latest.paymentKeyHash,
            verifiedAt: clock()
        };
    }

    return Object.freeze({ issue, verify });
}
