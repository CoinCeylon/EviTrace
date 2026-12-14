import {
    assertTreasuryAddress
} from "@evitrace/blockchain-sdk";

import {
    createWalletIdentityService
} from "./identity.mjs";

import {
    verifyWalletProof
} from "./wallet-proof.mjs";

const roles = new Set([
    "admin",
    "treasurer",
    "supervisor",
    "officer",
    "examiner"
]);

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

export function createWalletAuthorization({
    deployment,
    bindings,
    resolveSession,
    clock = Date.now,
    grantTtlMs = 600000,
    maxGrants = 1000
}) {
    requireThat(
        typeof resolveSession === "function",
        "Trusted session resolver required"
    );

    requireThat(
        Number.isSafeInteger(grantTtlMs) &&
        grantTtlMs > 0 &&
        grantTtlMs <= 1800000,
        "Invalid wallet verification lifetime"
    );

    requireThat(
        Number.isSafeInteger(maxGrants) &&
        maxGrants > 0,
        "Invalid wallet session capacity"
    );

    const gad = deployment?.institutions?.find(
        item => item.id === "gad"
    );

    requireThat(
        gad,
        "GAD deployment unavailable"
    );

    const administrator = gad.administrator;
    const treasury = gad.institution.treasury;

    requireThat(
        Array.isArray(bindings),
        "Approved wallet bindings required"
    );

    const approved = new Map();
    const usedKeys = new Set();

    for (const binding of bindings) {
        const {
            userId,
            role,
            address,
            paymentKeyHash
        } = binding;

        requireThat(
            typeof userId === "string" &&
            /^[A-Z0-9-]{4,50}$/.test(userId),
            "Invalid account identifier"
        );

        requireThat(
            roles.has(role),
            "Unsupported wallet role"
        );

        requireThat(
            !approved.has(userId),
            "Duplicate wallet account binding"
        );

        requireThat(
            typeof paymentKeyHash === "string" &&
            /^[a-f0-9]{56}$/.test(paymentKeyHash),
            "Invalid payment key hash"
        );

        requireThat(
            !usedKeys.has(paymentKeyHash),
            "Payment key already assigned"
        );

        requireThat(
            typeof address === "string" &&
            address.startsWith("addr_test1"),
            "Testnet payment address required"
        );

        assertTreasuryAddress(
            address,
            paymentKeyHash
        );

        if (role === "admin") {
            requireThat(
                paymentKeyHash === administrator,
                "Incorrect institutional Administrator"
            );

        } else if (role === "treasurer") {
            requireThat(
                paymentKeyHash === treasury,
                "Incorrect institutional Treasury"
            );

        } else {
            requireThat(
                paymentKeyHash !== administrator &&
                paymentKeyHash !== treasury,
                "Protected institutional signing key"
            );
        }

        approved.set(userId, Object.freeze({
            userId,
            role,
            address,
            paymentKeyHash
        }));

        usedKeys.add(paymentKeyHash);
    }

    requireThat(
        [...approved.values()].filter(
            item => item.role === "admin"
        ).length === 1,
        "One institutional Administrator binding required"
    );

    requireThat(
        [...approved.values()].filter(
            item => item.role === "treasurer"
        ).length === 1,
        "One institutional Treasury binding required"
    );

    const grants = new Map();
    const pending = new Map();

    async function resolveIdentity(session) {
        requireThat(
            typeof session?.sessionId === "string" &&
            session.sessionId.length > 0 &&
            typeof session.userId === "string",
            "Authenticated session required"
        );

        // Resolve the actual session from the backend.
        // Never trust client-provided role information.

        const live = await resolveSession(
            session.sessionId
        );

        requireThat(
            live?.active === true &&
            live.userId === session.userId &&
            Number.isSafeInteger(live.expiresAt) &&
            live.expiresAt > clock(),
            "Login session unavailable or expired"
        );

        const binding = approved.get(live.userId);

        requireThat(
            binding && binding.role === live.role,
            "Approved wallet identity unavailable"
        );

        return {
            ...binding,
            active: true,
            sessionExpiresAt: live.expiresAt
        };
    }

    const identityService =
        createWalletIdentityService({
            resolveIdentity,
            verifyProof: verifyWalletProof,
            clock
        });

    function removeExpiredGrants() {
        const now = clock();

        for (const [id, grant] of grants) {
            if (grant.expiresAt <= now) {
                grants.delete(id);
            }
        }
    }

    function revoke(session) {
        requireThat(typeof session?.sessionId === "string" && session.sessionId.length > 0, "Authenticated session required");
        grants.delete(session.sessionId);
        pending.delete(session.sessionId);
    }

    async function issue(session) {
        revoke(session);
        for (const [id, entry] of pending) {
            if (entry.expiresAt <= clock()) pending.delete(id);
        }
        requireThat(pending.size < maxGrants, "Wallet challenge capacity reached");
        const entry = {expiresAt: clock() + 120000, challengeId: null};
        pending.set(session.sessionId, entry);
        try {
            const challenge = await identityService.issue(session);
            requireThat(pending.get(session.sessionId) === entry, "Wallet challenge superseded");
            entry.challengeId = challenge.challengeId;
            entry.expiresAt = challenge.expiresAt;
            return challenge;
        } catch (error) {
            if (pending.get(session.sessionId) === entry) pending.delete(session.sessionId);
            throw error;
        }
    }

    async function verify(session, request) {
        const entry = pending.get(session?.sessionId);
        requireThat(entry && entry.challengeId === request?.challengeId, "Unknown or consumed wallet challenge");
        const verified = await identityService.verify(session, request);

        const live =
            await resolveIdentity(session);

        requireThat(
            verified.role === live.role &&
            verified.paymentKeyHash ===
                live.paymentKeyHash &&
            verified.address === live.address,
            "Wallet authorization changed"
        );

        removeExpiredGrants();

        requireThat(
            grants.has(session.sessionId) ||
            grants.size < maxGrants,
            "Wallet session capacity reached"
        );

        const expiresAt = Math.min(
            verified.verifiedAt + grantTtlMs,
            live.sessionExpiresAt
        );

        requireThat(
            expiresAt > clock(),
            "Wallet verification expired"
        );

        const grant = Object.freeze({
            ...verified,
            expiresAt
        });

        requireThat(pending.get(session.sessionId) === entry, "Wallet challenge superseded or revoked");
        pending.delete(session.sessionId);
        grants.set(session.sessionId, grant);

        return { ...grant };
    }

    async function requireVerified(session) {
        const live =
            await resolveIdentity(session);

        removeExpiredGrants();

        const grant =
            grants.get(session.sessionId);

        requireThat(
            grant &&
            grant.expiresAt > clock() &&
            grant.userId === session.userId &&
            grant.role === live.role &&
            grant.address === live.address &&
            grant.paymentKeyHash ===
                live.paymentKeyHash,
            "Verified wallet session required"
        );

        return { ...grant };
    }

    return Object.freeze({
        issue,
        verify,
        revoke,
        requireVerified
    });
}
