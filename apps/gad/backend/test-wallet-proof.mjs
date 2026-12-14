import test from "node:test";
import assert from "node:assert/strict";

import {
    generateKeyPairSync,
    sign
} from "node:crypto";

import { createRequire } from "node:module";

import {
    verifyWalletProof
} from "./blockchain/wallet-proof.mjs";

import {
    createWalletIdentityService
} from "./blockchain/identity.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const mesh = requireFromSdk("@meshsdk/core-cst");

await mesh.Crypto.ready();

function createSigner() {
    const { publicKey, privateKey } =
        generateKeyPairSync("ed25519");

    const publicBytes = publicKey.export({
        type: "spki",
        format: "der"
    }).subarray(-32);

    const paymentKeyHash =
        mesh.Crypto.Ed25519PublicKey
            .fromHex(publicBytes.toString("hex"))
            .hash()
            .hex();

    // Test-only adapter for Mesh's signing interface.
    // Private keys never leave this test process.

    const key = {
        toPublic() {
            return {
                bytes: () => publicBytes
            };
        },

        sign(hex) {
            const signature = sign(
                null,
                Buffer.from(hex, "hex"),
                privateKey
            );

            return {
                bytes: () => signature
            };
        }
    };

    return { key, paymentKeyHash };
}

const officer = createSigner();
const other = createSigner();

function enterpriseAddress(signer) {
    return mesh.Address.fromBytes(
        "60" + signer.paymentKeyHash
    );
}

const officerAddress =
    enterpriseAddress(officer);

const otherAddress =
    enterpriseAddress(other);

const baseAddress = mesh.Address.fromBytes(
    "00" +
    officer.paymentKeyHash +
    other.paymentKeyHash
);

function createProof(
    signer,
    address,
    payloadHex
) {
    return mesh.signData(payloadHex, {
        key: signer.key,
        address
    });
}

function fixture(
    signer = officer,
    address = officerAddress
) {
    const payload = JSON.stringify({
        domain: "EviTrace-GAD",
        purpose: "WALLET_OWNERSHIP",
        nonce: "offline-test-challenge"
    });

    const payloadHex =
        Buffer.from(payload, "utf8").toString("hex");

    return {
        payload,
        payloadHex,
        address: address.toBech32(),
        paymentKeyHash: signer.paymentKeyHash,
        proof: createProof(
            signer,
            address,
            payloadHex
        )
    };
}

test("verify real payment wallet ownership", async () => {
    const input = fixture();

    const cose = mesh.CoseSign1.fromCbor(
        input.proof.signature
    );

    console.log(
        "COSE address return type:",
        typeof cose.getAddress()
    );

    assert.equal(
        await verifyWalletProof(input),
        true
    );
});

test("verify payment key of base address", async () => {
    assert.equal(
        await verifyWalletProof(
            fixture(officer, baseAddress)
        ),
        true
    );
});

test("reject another valid wallet signature", async () => {
    const input = fixture();

    input.proof = createProof(
        other,
        otherAddress,
        input.payloadHex
    );

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("reject staking key instead of payment key", async () => {
    const input = fixture(
        officer,
        baseAddress
    );

    input.proof = createProof(
        other,
        baseAddress,
        input.payloadHex
    );

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("reject a changed challenge payload", async () => {
    const input = fixture();

    input.payload += "-changed";

    input.payloadHex =
        Buffer.from(
            input.payload, "utf8"
        ).toString("hex");

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("reject tampered signature", async () => {
    const input = fixture();

    const signature = input.proof.signature;
    const finalByte = signature.slice(-2);

    input.proof.signature =
        signature.slice(0, -2) +
        (finalByte === "00" ? "01" : "00");

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("reject mismatched signed address", async () => {
    const input = fixture();

    input.proof = createProof(
        officer,
        otherAddress,
        input.payloadHex
    );

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("reject malformed COSE proof", async () => {
    const input = fixture();

    input.proof = {
        key: "a100",
        signature: "ffff"
    };

    assert.equal(
        await verifyWalletProof(input),
        false
    );
});

test("verify real challenge and prevent replay", async () => {
    const session = {
        userId: "GAD-OFFICER-01",
        sessionId: "test-session"
    };

    const service = createWalletIdentityService({
        resolveIdentity: async () => ({
            active: true,
            role: "officer",
            address: officerAddress.toBech32(),
            paymentKeyHash: officer.paymentKeyHash
        }),

        verifyProof: verifyWalletProof
    });

    const challenge =
        await service.issue(session);

    const input = {
        challengeId: challenge.challengeId,

        proof: createProof(
            officer,
            officerAddress,
            challenge.payloadHex
        )
    };

    const verified = await service.verify(
        session,
        input
    );

    assert.equal(
        verified.paymentKeyHash,
        officer.paymentKeyHash
    );

    await assert.rejects(
        service.verify(session, input),
        /Unknown or consumed/
    );
});

import {
    InstitutionKind,
    createCardanoDeploymentConfig
} from "@evitrace/blockchain-sdk";

import {
    createWalletAuthorization
} from "./blockchain/wallet-authorization.mjs";

const adminHash = "22".repeat(28);
const treasuryHash = "33".repeat(28);

const authDeployment =
    createCardanoDeploymentConfig({
        network: "preprod",
        institutions: [
            {
                id: "police-a",
                kind: InstitutionKind.Police,
                administrator: "01".repeat(28),
                treasury: "02".repeat(28),
                seed: {
                    transactionId: "03".repeat(32),
                    outputIndex: 0
                }
            },
            {
                id: "police-b",
                kind: InstitutionKind.Police,
                administrator: "04".repeat(28),
                treasury: "05".repeat(28),
                seed: {
                    transactionId: "06".repeat(32),
                    outputIndex: 0
                }
            },
            {
                id: "gad",
                kind: InstitutionKind.GovernmentAnalyst,
                administrator: adminHash,
                treasury: treasuryHash,
                seed: {
                    transactionId: "07".repeat(32),
                    outputIndex: 0
                }
            }
        ]
    });

function authFixture() {
    let time = 100000;

    const session = {
        userId: "GAD-OFFICER-01",
        sessionId: "session-officer-01"
    };

    const sessions = new Map([
        [
            session.sessionId,
            {
                userId: session.userId,
                role: "officer",
                active: true,
                expiresAt: time + 1800000
            }
        ]
    ]);

    function binding(userId, role, paymentKeyHash) {
        return {
            userId,
            role,
            paymentKeyHash,
            address: mesh.Address.fromBytes(
                "60" + paymentKeyHash
            ).toBech32()
        };
    }

    const bindings = [
        binding(
            "GAD-ADMIN-01",
            "admin",
            adminHash
        ),
        binding(
            "GAD-TREASURER-01",
            "treasurer",
            treasuryHash
        ),
        binding(
            session.userId,
            "officer",
            officer.paymentKeyHash
        ),
        binding(
            "GAD-SUPERVISOR-01",
            "supervisor",
            other.paymentKeyHash
        )
    ];

    const options = {
        deployment: authDeployment,
        bindings,
        clock: () => time,
        resolveSession: async id =>
            sessions.get(id)
    };

    const service =
        createWalletAuthorization(options);

    async function authenticate() {
        const challenge =
            await service.issue(session);

        return service.verify(session, {
            challengeId: challenge.challengeId,
            proof: createProof(
                officer,
                officerAddress,
                challenge.payloadHex
            )
        });
    }

    return {
        service,
        session,
        sessions,
        bindings,
        options,
        binding,
        authenticate,
        advance: ms => {
            time += ms;
        }
    };
}

test("bind real wallet proof to authenticated account", async () => {
    const f = authFixture();

    const grant = await f.authenticate();

    assert.equal(
        grant.paymentKeyHash,
        officer.paymentKeyHash
    );

    assert.deepEqual(
        await f.service.requireVerified(f.session),
        grant
    );
});

test("require ownership proof before wallet access", async () => {
    const f = authFixture();

    await assert.rejects(
        f.service.requireVerified(f.session),
        /Verified wallet session required/
    );
});

test("prevent wallet grant reuse across login sessions", async () => {
    const f = authFixture();

    await f.authenticate();

    const secondSession = {
        ...f.session,
        sessionId: "second-login"
    };

    f.sessions.set(
        secondSession.sessionId,
        {
            ...f.sessions.get(f.session.sessionId)
        }
    );

    await assert.rejects(
        f.service.requireVerified(secondSession),
        /Verified wallet session required/
    );
});

test("expire wallet verification after ten minutes", async () => {
    const f = authFixture();

    await f.authenticate();

    f.advance(600001);

    await assert.rejects(
        f.service.requireVerified(f.session),
        /Verified wallet session required/
    );
});

test("reject wallet access after logout", async () => {
    const f = authFixture();

    await f.authenticate();

    f.sessions.delete(f.session.sessionId);

    await assert.rejects(
        f.service.requireVerified(f.session),
        /Login session unavailable/
    );
});

test("reject wallet access after account role changes", async () => {
    const f = authFixture();

    await f.authenticate();

    f.sessions.get(
        f.session.sessionId
    ).role = "examiner";

    await assert.rejects(
        f.service.requireVerified(f.session),
        /Approved wallet identity unavailable/
    );
});

test("prevent multiple accounts sharing a payment key", () => {
    const f = authFixture();

    f.bindings.push({
        ...f.bindings[2],
        userId: "GAD-OFFICER-02"
    });

    assert.throws(
        () => createWalletAuthorization(f.options),
        /Payment key already assigned/
    );
});

test("reject incorrect institutional Administrator binding", () => {
    const f = authFixture();

    f.bindings[0] = f.binding(
        "GAD-ADMIN-01",
        "admin",
        "44".repeat(28)
    );

    assert.throws(
        () => createWalletAuthorization(f.options),
        /Incorrect institutional Administrator/
    );
});

test("reject incorrect institutional Treasury binding", () => {
    const f = authFixture();

    f.bindings[1] = f.binding(
        "GAD-TREASURER-01",
        "treasurer",
        "55".repeat(28)
    );

    assert.throws(
        () => createWalletAuthorization(f.options),
        /Incorrect institutional Treasury/
    );
});

test("reject recipient wallet authorization binding", () => {
    const f = authFixture();

    f.bindings.push(
        f.binding(
            "RECIPIENT-A",
            "recipient",
            "66".repeat(28)
        )
    );

    assert.throws(
        () => createWalletAuthorization(f.options),
        /Unsupported wallet role/
    );
});

test("wallet verification cannot outlive login session", async () => {
    const f = authFixture();

    f.sessions.get(
        f.session.sessionId
    ).expiresAt = 130000;

    const grant = await f.authenticate();

    assert.equal(grant.expiresAt, 130000);

    f.advance(30001);

    await assert.rejects(
        f.service.requireVerified(f.session),
        /Login session unavailable/
    );
});

import { createGad } from "./server.mjs";

async function apiFixture(t) {
    const f = authFixture();

    const app = await createGad({
        mode: "cardano-staging",

        cardanoRuntime: {
            walletAuthorization: f.service,

            allowedOrigin: "http://localhost:5173",

            async authenticate(req) {
                if (
                    req.headers.cookie ===
                    "gad_session=test-only"
                ) {
                    return f.session;
                }

                return null;
            }
        }
    });

    await new Promise(resolve =>
        app.server.listen(
            0, "127.0.0.1", resolve
        )
    );

    t.after(() => app.close());

    const base =
        "http://127.0.0.1:" +
        app.server.address().port;

    async function request(
        endpoint,
        {
            method = "POST",
            body = {},
            authenticated = true,
            origin
        } = {}
    ) {
        return fetch(base + endpoint, {
            method,

            headers: {
                "Content-Type": "application/json",

                ...(authenticated
                    ? {
                        Cookie: "gad_session=test-only"
                    }
                    : {}),

                ...(origin
                    ? { Origin: origin }
                    : {})
            },

            ...(method === "GET"
                ? {}
                : {
                    body: JSON.stringify(body)
                })
        });
    }

    return {
        ...f,
        request
    };
}

const challengeEndpoint =
    "/api/v1/cardano/wallet/challenge";

const verifyEndpoint =
    "/api/v1/cardano/wallet/verify";

test("Cardano staging requires trusted runtime configuration", async () => {
    await assert.rejects(
        createGad({
            mode: "cardano-staging"
        }),
        /Trusted Cardano runtime configuration required/
    );
});

test("reject unsupported application mode", async () => {
    await assert.rejects(
        createGad({
            mode: "unknown"
        }),
        /Unsupported GAD application mode/
    );
});

test("report isolated Cardano staging health", async t => {
    const f = await apiFixture(t);

    const response = await f.request(
        "/api/v1/health",
        { method: "GET" }
    );

    assert.equal(response.status, 200);

    const health = await response.json();

    assert.equal(health.mode, "cardano-staging");
    assert.equal(health.simulation, false);
    assert.equal(health.operational, false);
    assert.equal(health.cardano, "not-connected");
});

test("prevent access to legacy demo endpoints", async t => {
    const f = await apiFixture(t);

    for (const endpoint of [
        "/api/v1/wallet/action",
        "/api/v1/auth/login",
        "/api/v1/admin/accounts"
    ]) {
        const response =
            await f.request(endpoint);

        assert.equal(response.status, 404);
    }
});

test("reject unauthenticated wallet challenge", async t => {
    const f = await apiFixture(t);

    const response = await f.request(
        challengeEndpoint,
        { authenticated: false }
    );

    assert.equal(response.status, 401);
});

test("verify real ownership proof through HTTP API", async t => {
    const f = await apiFixture(t);

    const challengeResponse =
        await f.request(challengeEndpoint);

    assert.equal(challengeResponse.status, 200);

    const challenge =
        await challengeResponse.json();

    const body = {
        challengeId: challenge.challengeId,

        proof: createProof(
            officer,
            officerAddress,
            challenge.payloadHex
        )
    };

    const response = await f.request(
        verifyEndpoint,
        { body }
    );

    assert.equal(response.status, 200);

    const grant = await response.json();

    assert.equal(grant.verified, true);

    assert.equal(
        grant.paymentKeyHash,
        officer.paymentKeyHash
    );

    assert.equal(
        Object.hasOwn(grant, "sessionId"),
        false
    );

    const stored =
        await f.service.requireVerified(f.session);

    assert.equal(
        stored.paymentKeyHash,
        officer.paymentKeyHash
    );

    const replay = await f.request(
        verifyEndpoint,
        { body }
    );

    assert.equal(replay.status, 403);
});

test("reject cross-origin wallet authorization requests", async t => {
    const f = await apiFixture(t);

    const response = await f.request(
        challengeEndpoint,
        { origin: "https://untrusted.example" }
    );

    assert.equal(response.status, 403);
});

test("reject client-supplied wallet identity", async t => {
    const f = await apiFixture(t);

    const response = await f.request(
        challengeEndpoint,
        {
            body: {
                role: "treasurer",
                paymentKeyHash: treasuryHash
            }
        }
    );

    assert.equal(response.status, 400);
});

test("reject malformed wallet verification request", async t => {
    const f = await apiFixture(t);

    const response = await f.request(
        verifyEndpoint,
        {
            body: {
                challengeId: "invalid",
                proof: {}
            }
        }
    );

    assert.equal(response.status, 400);
});

import { DatabaseSync } from "node:sqlite";

import {
    createStagingAuth
} from "./blockchain/staging-auth.mjs";

import {
    createStagingRuntime
} from "./blockchain/staging-runtime.mjs";

const stagingPassword =
    "Offline-Test-Password-2026!";

async function stagingFixture(t) {
    const f = authFixture();

    const db = new DatabaseSync(":memory:");

    let time = 100000;

    const runtime = createStagingRuntime({
        db,

        deployment: authDeployment,

        bindings: f.bindings,

        allowedOrigin: "http://localhost:5173",

        clock: () => time
    });

    runtime.authService.provision({
        userId: f.session.userId,
        role: "officer",
        password: stagingPassword
    });

    const app = await createGad({
        mode: "cardano-staging",
        cardanoRuntime: runtime
    });

    await new Promise(resolve =>
        app.server.listen(
            0, "127.0.0.1", resolve
        )
    );

    t.after(async () => {
        await app.close();
        db.close();
    });

    const base =
        "http://127.0.0.1:" +
        app.server.address().port;

    let cookie = "";

    async function request(endpoint, {
        method = "POST",
        body = {},
        origin = "http://localhost:5173"
    } = {}) {
        const response = await fetch(
            base + endpoint,
            {
                method,

                headers: {
                    "Content-Type": "application/json",
                    Origin: origin,
                    ...(cookie
                        ? { Cookie: cookie }
                        : {})
                },

                ...(method === "GET"
                    ? {}
                    : {
                        body: JSON.stringify(body)
                    })
            }
        );

        const received =
            response.headers.get("set-cookie");

        if (received) {
            cookie = received.split(";")[0];
        }

        return response;
    }

    function login(password = stagingPassword) {
        return request("/api/v1/auth/login", {
            body: {
                user: f.session.userId,
                password
            }
        });
    }

    return {
        db,
        runtime,
        request,
        login,

        advance(ms) {
            time += ms;
        }
    };
}

test("persistent staging account supports actual HTTP login", async t => {
    const f = await stagingFixture(t);

    const response = await f.login();

    assert.equal(response.status, 200);

    const body = await response.json();

    assert.equal(body.user, "GAD-OFFICER-01");
    assert.equal(body.role, "officer");

    assert.equal(
        Object.hasOwn(body, "token"),
        false
    );

    const cookie =
        response.headers.get("set-cookie");

    assert.match(cookie, /gad_cardano_session=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);

    const me = await f.request(
        "/api/v1/auth/me",
        { method: "GET" }
    );

    assert.equal(me.status, 200);
    assert.equal((await me.json()).role, "officer");
});

test("staging rejects incorrect password", async t => {
    const f = await stagingFixture(t);

    const response =
        await f.login("wrong-password");

    assert.equal(response.status, 401);
});

test("staging accounts have no automatic demo credentials", async t => {
    const f = await stagingFixture(t);

    const response = await f.request(
        "/api/v1/auth/login",
        {
            body: {
                user: "GAD-TREASURER-01",
                password: stagingPassword
            }
        }
    );

    assert.equal(response.status, 401);
});

test("verify actual wallet proof after password login", async t => {
    const f = await stagingFixture(t);

    assert.equal(
        (await f.login()).status,
        200
    );

    const response =
        await f.request(challengeEndpoint);

    assert.equal(response.status, 200);

    const challenge = await response.json();

    const verification = await f.request(
        verifyEndpoint,
        {
            body: {
                challengeId:
                    challenge.challengeId,

                proof: createProof(
                    officer,
                    officerAddress,
                    challenge.payloadHex
                )
            }
        }
    );

    assert.equal(verification.status, 200);

    const grant = await verification.json();

    assert.equal(grant.verified, true);
    assert.equal(grant.role, "officer");

    assert.equal(
        grant.paymentKeyHash,
        officer.paymentKeyHash
    );
});

test("staging logout revokes authenticated access", async t => {
    const f = await stagingFixture(t);

    await f.login();

    const logout = await f.request(
        "/api/v1/auth/logout"
    );

    assert.equal(logout.status, 200);

    const challenge =
        await f.request(challengeEndpoint);

    assert.equal(challenge.status, 401);
});

test("staging session expires automatically", async t => {
    const f = await stagingFixture(t);

    await f.login();

    f.advance(1800001);

    const response = await f.request(
        "/api/v1/auth/me",
        { method: "GET" }
    );

    assert.equal(response.status, 401);
});

test("inactive persistent account loses existing session", async t => {
    const f = await stagingFixture(t);

    await f.login();

    f.db.prepare(`
        UPDATE gad_cardano_accounts
        SET active = 0
        WHERE user_id = ?
    `).run("GAD-OFFICER-01");

    const response =
        await f.request(challengeEndpoint);

    assert.equal(response.status, 401);
});

test("reject cross-origin password login", async t => {
    const f = await stagingFixture(t);

    const response = await f.request(
        "/api/v1/auth/login",
        {
            origin: "https://untrusted.example",

            body: {
                user: "GAD-OFFICER-01",
                password: stagingPassword
            }
        }
    );

    assert.equal(response.status, 403);
});

test("rate limit repeated invalid passwords", async t => {
    const f = await stagingFixture(t);

    for (let i = 0; i < 10; i++) {
        const response =
            await f.login("wrong-password");

        assert.equal(response.status, 401);
    }

    const blocked = await f.login();

    assert.equal(blocked.status, 429);
});

test("store salted password hashes instead of plaintext", async t => {
    const f = await stagingFixture(t);

    const row = f.db.prepare(`
        SELECT *
        FROM gad_cardano_accounts
        WHERE user_id = ?
    `).get("GAD-OFFICER-01");

    assert.match(row.salt, /^[a-f0-9]{32}$/);
    assert.match(row.password_hash, /^[a-f0-9]{64}$/);

    assert.notEqual(
        row.password_hash,
        stagingPassword
    );

    assert.equal(
        Object.hasOwn(row, "password"),
        false
    );
});

test("stored account can be used by a fresh authentication service", async t => {
    const f = await stagingFixture(t);

    const restarted = createStagingAuth({
        db: f.db
    });

    const result = restarted.login({
        userId: "GAD-OFFICER-01",
        password: stagingPassword,
        ip: "127.0.0.1"
    });

    assert.equal(
        result.session.role,
        "officer"
    );
});

test("staging continues blocking simulated transaction approvals", async t => {
    const f = await stagingFixture(t);

    await f.login();

    const response = await f.request(
        "/api/v1/wallet/action"
    );

    assert.equal(response.status, 404);
});

import {
    mkdtempSync,
    writeFileSync,
    chmodSync,
    rmSync,
    existsSync
} from "node:fs";

import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    openPersistentStaging
} from "./blockchain/staging-persistence.mjs";

function persistentFixture(t) {
    const f = authFixture();

    const directory = mkdtempSync(
        join(tmpdir(), "gad-cardano-test-")
    );

    chmodSync(directory, 0o700);

    const deploymentFile =
        join(directory, "deployment.json");

    const bindingFile =
        join(directory, "wallet-bindings.json");

    writeFileSync(
        deploymentFile,
        JSON.stringify(
            authDeployment,
            (_, value) =>
                typeof value === "bigint"
                    ? value.toString()
                    : value
        ),
        { mode: 0o600 }
    );

    writeFileSync(
        bindingFile,
        JSON.stringify(f.bindings),
        { mode: 0o600 }
    );

    t.after(() => rmSync(directory, {
        recursive: true,
        force: true
    }));

    const opened = [];

    t.after(() => {
        for (const item of opened) {
            item.close();
        }
    });

    function open() {
        const item = openPersistentStaging({
            directory
        });

        opened.push(item);

        return item;
    }

    return {
        directory,
        deploymentFile,
        bindingFile,
        open
    };
}

test("persistent staging creates a separate database", t => {
    const f = persistentFixture(t);

    const p = f.open();

    assert.ok(existsSync(
        join(
            f.directory,
            "cardano-staging.sqlite"
        )
    ));

    assert.equal(
        existsSync(join(f.directory, "gad.sqlite")),
        false
    );

    assert.ok(p.transactions);
    assert.ok(p.reservations);
});

test("staging accounts survive database restart", t => {
    const f = persistentFixture(t);

    const first = f.open();

    first.provisionAccount({
        userId: "GAD-OFFICER-01",
        password: stagingPassword
    });

    first.close();

    const second = f.open();

    const login =
        second.runtime.authService.login({
            userId: "GAD-OFFICER-01",
            password: stagingPassword,
            ip: "127.0.0.1"
        });

    assert.equal(login.session.role, "officer");
});

test("persistent startup does not reuse previous sessions", t => {
    const f = persistentFixture(t);
    const first = f.open();

    first.provisionAccount({
        userId: "GAD-OFFICER-01",
        password: stagingPassword
    });

    const login =
        first.runtime.authService.login({
            userId: "GAD-OFFICER-01",
            password: stagingPassword,
            ip: "127.0.0.1"
        });

    first.close();

    const second = f.open();

    const session =
        second.runtime.authenticate({
            headers: {
                cookie:
                    "gad_cardano_session=" +
                    login.token
            }
        });

    assert.equal(session, null);
});

test("reject provisioning an unbound account", t => {
    const f = persistentFixture(t);
    const p = f.open();

    assert.throws(
        () => p.provisionAccount({
            userId: "UNKNOWN-ACCOUNT",
            password: stagingPassword
        }),
        /Approved wallet binding required/
    );
});

test("reject overwriting an existing account", t => {
    const f = persistentFixture(t);
    const p = f.open();

    const account = {
        userId: "GAD-OFFICER-01",
        password: stagingPassword
    };

    p.provisionAccount(account);

    assert.throws(
        () => p.provisionAccount(account)
    );
});

test("reject staging configuration with public permissions", t => {
    const f = persistentFixture(t);

    chmodSync(f.bindingFile, 0o644);

    assert.throws(
        () => f.open(),
        /must be private/
    );
});

test("reject missing deployment configuration", t => {
    const f = persistentFixture(t);

    rmSync(f.deploymentFile);

    assert.throws(
        () => f.open(),
        /ENOENT/
    );
});

test("reject non-Preprod persistent deployment", t => {
    const f = persistentFixture(t);

    writeFileSync(
        f.deploymentFile,
        JSON.stringify({
            ...authDeployment,
            network: "mainnet"
        })
    );

    assert.throws(
        () => f.open(),
        /Preprod deployment required/
    );
});

test("persistent staging operations survive restart", async t => {
    const f = persistentFixture(t);

    const first = f.open();

    await first.transactions.createDraft({
        operationId: "STAGING-OP-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "EV-STAGING-001"
    });

    first.close();

    const second = f.open();

    const record =
        await second.transactions.get(
            "STAGING-OP-001"
        );

    assert.equal(record.status, "DRAFT");

    assert.equal(
        record.subjectId,
        "EV-STAGING-001"
    );
});
