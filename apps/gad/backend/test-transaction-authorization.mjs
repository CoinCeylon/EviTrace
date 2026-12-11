import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";

import {
    generateKeyPairSync,
    sign
} from "node:crypto";

import {
    getTransactionBodyHash
} from "@evitrace/blockchain-sdk";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createTransactionAuthorization
} from "./blockchain/transaction-authorization.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Crypto } =
    requireFromSdk("@meshsdk/core-cst");

await Crypto.ready();

function signer(role) {
    const keys = generateKeyPairSync("ed25519");

    const publicHex = keys.publicKey.export({
        type: "spki",
        format: "der"
    }).subarray(-32).toString("hex");

    const keyHash =
        Crypto.Ed25519PublicKey
            .fromHex(publicHex)
            .hash()
            .hex();

    return {
        role,
        keyHash,
        publicHex,
        privateKey: keys.privateKey
    };
}

const officer = signer("officer");
const examiner = signer("examiner");
const supervisor = signer("supervisor");
const treasury = signer("treasurer");
const administrator = signer("admin");

function ref(byte) {
    return {
        txHash: byte.repeat(32),
        outputIndex: 0
    };
}

function witness(signer, unsignedTx) {
    const signature = sign(
        null,
        Buffer.from(
            getTransactionBodyHash(unsignedTx),
            "hex"
        ),
        signer.privateKey
    ).toString("hex");

    return "a10081825820" +
        signer.publicHex +
        "5840" +
        signature;
}

function unsignedTransaction(
    signers,
    registryOperation
) {
    function inputs(items) {
        return (128 + items.length).toString(16) +
            items.map(byte =>
                "825820" +
                byte.repeat(32) +
                "00"
            ).join("");
    }

    const required =
        (128 + signers.length).toString(16) +
        signers.map(item =>
            "581c" + item.keyHash
        ).join("");

    const body =
        "a6" +
        "00" + inputs(["41", "42"]) +
        "0180" +
        "0200" +
        "0d" + inputs(["43"]) +
        "0e" + required +
        "12" + inputs(
            registryOperation ? [] : ["44"]
        );

    return "84" + body + "a0f5f6";
}

async function fixture(
    t,
    operationType = "ACCEPT_EVIDENCE"
) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const store =
        createSqliteTransactions(db);

    const initializing =
        operationType === "INITIALIZE_REGISTRY";

    const replacing =
        operationType === "REPLACE_SUPERVISOR";

    const registryOperation =
        initializing || replacing;

    const initiator = registryOperation
        ? administrator
        : operationType === "RECORD_REPORT"
            ? examiner
            : officer;

    const signers = registryOperation
        ? [administrator, treasury]
        : [initiator, supervisor, treasury];

    const unsignedTx = unsignedTransaction(
        signers,
        registryOperation
    );

    const signerRoles = registryOperation
        ? {
            administrator: administrator.keyHash,
            treasury: treasury.keyHash
        }
        : {
            initiator: initiator.keyHash,
            supervisor: supervisor.keyHash,
            treasury: treasury.keyHash
        };

    await store.createDraft({
        operationId: "OP-001",
        operationType,
        subjectId: "EV-001"
    });

    await store.prepareReserved("OP-001", {
        operationType,
        unsignedTx,
        requiredSigners:
            signers.map(item => item.keyHash),

        signerRoles,

        expectedState: {
            version: 2n
        },

        previousState: {
            supervisor: supervisor.keyHash,
            version: 1n
        },

        registryReference: ref("44"),

        reservationEntries: [
            {
                reference: ref("41"),
                purpose: initializing
                    ? "registry-seed"
                    : replacing
                        ? "registry-state"
                        : "evidence-state"
            },
            {
                reference: ref("42"),
                purpose: "funding"
            },
            {
                reference: ref("43"),
                purpose: "collateral"
            }
        ]
    });

    const grants = new Map();

    function sessionFor(signer, role = signer.role) {
        const session = {
            userId: "USER-" + signer.role,
            sessionId: "SESSION-" + signer.role
        };

        grants.set(session.sessionId, {
            userId: session.userId,
            role,
            paymentKeyHash: signer.keyHash
        });

        return session;
    }

    const registry = initializing
        ? null
        : {
            utxo: {
                input: ref(
                    replacing ? "41" : "44"
                )
            },

            datum: {
                supervisor: supervisor.keyHash,
                version: 1n
            }
        };

    const authorization =
        createTransactionAuthorization({
            store,

            walletAuthorization: {
                async requireVerified(session) {
                    const grant =
                        grants.get(session.sessionId);

                    if (!grant) {
                        throw new Error(
                            "Verified wallet session required"
                        );
                    }

                    return { ...grant };
                }
            },

            readRegistry: async () => registry
        });

    async function approve(
        signer,
        role = signer.role
    ) {
        return authorization.addWitness(
            sessionFor(signer, role),
            "OP-001",
            {
                witnessCbor: witness(
                    signer,
                    unsignedTx
                )
            }
        );
    }

    return {
        store,
        authorization,
        registry,
        unsignedTx,
        grants,
        approve,
        sessionFor
    };
}

test("enforce Officer Supervisor Treasury sequence", async t => {
    const f = await fixture(t);

    await f.approve(officer);
    await f.approve(supervisor);

    const result =
        await f.approve(treasury);

    assert.equal(
        result.status,
        "READY_FOR_SUBMISSION"
    );

    assert.deepEqual(
        result.collectedWitnesses.map(
            item => item.signer
        ),
        [
            officer.keyHash,
            supervisor.keyHash,
            treasury.keyHash
        ]
    );
});

test("reject Supervisor signing before Officer", async t => {
    const f = await fixture(t);

    await assert.rejects(
        f.approve(supervisor),
        /Incorrect signing order/
    );
});

test("reject Treasurer signing before Supervisor", async t => {
    const f = await fixture(t);

    await f.approve(officer);

    await assert.rejects(
        f.approve(treasury),
        /Incorrect signing order/
    );
});

test("reject correct payment key with incorrect role", async t => {
    const f = await fixture(t);

    await assert.rejects(
        f.approve(officer, "examiner"),
        /Role or wallet not authorized/
    );
});

test("reject missing verified wallet session", async t => {
    const f = await fixture(t);

    await assert.rejects(
        f.authorization.addWitness(
            {
                userId: "UNKNOWN",
                sessionId: "UNKNOWN"
            },
            "OP-001",
            {
                witnessCbor: witness(
                    officer,
                    f.unsignedTx
                )
            }
        ),
        /Verified wallet session required/
    );
});

test("reject witness belonging to another signer", async t => {
    const f = await fixture(t);

    await assert.rejects(
        f.authorization.addWitness(
            f.sessionFor(officer),
            "OP-001",
            {
                witnessCbor: witness(
                    treasury,
                    f.unsignedTx
                )
            }
        )
    );

    const record = await f.store.get("OP-001");

    assert.equal(
        record.collectedWitnesses.length,
        0
    );
});

test("reject changed Registry reference", async t => {
    const f = await fixture(t);

    f.registry.utxo.input = ref("99");

    await assert.rejects(
        f.approve(officer),
        /Supervisor Registry changed/
    );
});

test("reject incorrect current Supervisor", async t => {
    const f = await fixture(t);

    f.registry.datum.supervisor =
        examiner.keyHash;

    await assert.rejects(
        f.approve(officer),
        /Current Supervisor does not match/
    );
});

test("prevent direct atomic witness authorization bypass", async t => {
    const f = await fixture(t);

    await assert.rejects(
        f.store.addWitness("OP-001", {
            expectedSigner: officer.keyHash,

            witnessCbor: witness(
                officer,
                f.unsignedTx
            )
        }),
        /Transaction authorization required/
    );
});

test("require Examiner role for report recording", async t => {
    const f = await fixture(
        t,
        "RECORD_REPORT"
    );

    await assert.rejects(
        f.approve(examiner, "officer"),
        /Role or wallet not authorized/
    );

    await f.approve(examiner);
    await f.approve(supervisor);

    const result =
        await f.approve(treasury);

    assert.equal(
        result.status,
        "READY_FOR_SUBMISSION"
    );
});

test("enforce Administrator Treasury Registry sequence", async t => {
    const f = await fixture(
        t,
        "INITIALIZE_REGISTRY"
    );

    await assert.rejects(
        f.approve(treasury),
        /Incorrect signing order/
    );

    await f.approve(administrator);

    const result =
        await f.approve(treasury);

    assert.equal(
        result.status,
        "READY_FOR_SUBMISSION"
    );

    assert.equal(
        result.collectedWitnesses.length,
        2
    );
});

test("reject stale Supervisor replacement", async t => {
    const f = await fixture(
        t,
        "REPLACE_SUPERVISOR"
    );

    f.registry.utxo.input = ref("99");

    await assert.rejects(
        f.approve(administrator),
        /Supervisor Registry changed/
    );
});

test("repeated authorized witness remains idempotent", async t => {
    const f = await fixture(t);

    await f.approve(officer);
    await f.approve(officer);

    const record = await f.store.get("OP-001");

    assert.equal(
        record.collectedWitnesses.length,
        1
    );
});

import { createGad } from "./server.mjs";

import {
    createOperationApi
} from "./blockchain/operation-api.mjs";

async function operationHttpFixture(t) {
    const f = await fixture(t);

    const sessions = new Map();

    for (const person of [
        officer,
        examiner,
        supervisor,
        treasury,
        administrator
    ]) {
        const session = f.sessionFor(person);

        sessions.set(person.role, session);
    }

    const walletAuthorization = {
        async issue() {
            throw new Error("Not used in this test");
        },

        async verify() {
            throw new Error("Not used in this test");
        },

        async requireVerified(session) {
            const grant = f.grants.get(
                session.sessionId
            );

            if (!grant) {
                throw new Error("Verified wallet required");
            }

            return { ...grant };
        }
    };

    let applicationAccess = true;
    let signingAllowed = true;

    const operationApi = createOperationApi({
        store: f.store,
        walletAuthorization,
        listOperationIds: async () => ["OP-001", "MISSING"],
        readRegistry: async () => f.registry,

        checkOperationAccess:
            async () => applicationAccess,

        checkSigningAllowed:
            async () => signingAllowed
    });

    const origin = "http://localhost:5173";

    const app = await createGad({
        mode: "cardano-staging",

        cardanoRuntime: {
            walletAuthorization,
            operationApi,
            allowedOrigin: origin,

            async authenticate(req) {
                return sessions.get(
                    req.headers.cookie?.slice(5)
                ) || null;
            }
        }
    });

    await new Promise(resolve =>
        app.server.listen(
            0, "127.0.0.1", resolve
        )
    );

    t.after(() => app.close());

    const base = "http://127.0.0.1:" +
        app.server.address().port;

    const endpoint =
        "/api/v1/cardano/operations/OP-001";

    function request(role, suffix = "", body) {
        return fetch(base + endpoint + suffix, {
            method: body === undefined
                ? "GET"
                : "POST",

            headers: {
                Origin: origin,
                "Content-Type": "application/json",
                Cookie: "test=" + role
            },

            ...(body === undefined
                ? {}
                : { body: JSON.stringify(body) })
        });
    }

    function approve(person) {
        return request(
            person.role,
            "/witness",
            {
                witnessCbor: witness(
                    person,
                    f.unsignedTx
                )
            }
        );
    }

    return {
        ...f,
        request,
        approve,
        queue(role, options = {}) {
            return fetch(base + "/api/v1/cardano/operations", {
                ...options, headers: { Origin: origin, Cookie: "test=" + role, ...options.headers }
            });
        },

        denyAccess() {
            applicationAccess = false;
        },

        denySigning() {
            signingAllowed = false;
        }
    };
}

test("retrieve authorized operation signing payload", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request("officer");

    assert.equal(response.status, 200);

    const data = await response.json();

    assert.equal(data.nextSigner, "officer");
    assert.equal(data.canSign, true);
    assert.equal(data.unsignedTx, f.unsignedTx);
    assert.equal(data.signatureCount, 0);
    assert.equal(data.requiredSignatureCount, 3);

    assert.equal(
        Object.hasOwn(data, "collectedWitnesses"),
        false
    );

    assert.equal(
        Object.hasOwn(data, "signedTx"),
        false
    );
});

test("Supervisor cannot retrieve signing payload too early", async t => {
    const f = await operationHttpFixture(t);

    const response =
        await f.request("supervisor");

    assert.equal(response.status, 200);

    const data = await response.json();

    assert.equal(data.canSign, false);

    assert.equal(
        Object.hasOwn(data, "unsignedTx"),
        false
    );
});

test("Treasurer cannot access unapproved operational transaction", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request("treasurer");

    assert.equal(response.status, 404);
});

test("reject access by unrelated wallet", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request("examiner");

    assert.equal(response.status, 404);
});

test("reject unauthenticated operation access", async t => {
    const f = await operationHttpFixture(t);

    assert.equal(
        (await f.request("unknown")).status,
        401
    );
});

test("collect three real signatures through operation HTTP API", async t => {
    const f = await operationHttpFixture(t);

    assert.equal(
        (await f.approve(officer)).status,
        200
    );

    const supervisorView =
        await f.request("supervisor");

    assert.equal(
        (await supervisorView.json()).canSign,
        true
    );

    assert.equal(
        (await f.approve(supervisor)).status,
        200
    );

    const treasuryView =
        await f.request("treasurer");

    assert.equal(
        (await treasuryView.json()).canSign,
        true
    );

    const response =
        await f.approve(treasury);

    assert.equal(response.status, 200);

    const result = await response.json();

    assert.equal(
        result.status,
        "READY_FOR_SUBMISSION"
    );

    assert.equal(result.signatureCount, 3);
});

test("reject witness containing client-selected signer", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request(
        "officer",
        "/witness",
        {
            expectedSigner: treasury.keyHash,

            witnessCbor: witness(
                officer,
                f.unsignedTx
            )
        }
    );

    assert.equal(response.status, 400);
});

test("application policy can deny operation access", async t => {
    const f = await operationHttpFixture(t);

    f.denyAccess();

    assert.equal(
        (await f.request("officer")).status,
        404
    );
});

test("application policy can prevent transaction signing", async t => {
    const f = await operationHttpFixture(t);

    f.denySigning();

    const response =
        await f.request("officer");

    assert.equal(
        (await response.json()).canSign,
        false
    );

    assert.equal(
        (await f.approve(officer)).status,
        409
    );
});

test("operation HTTP API rejects changed Registry", async t => {
    const f = await operationHttpFixture(t);

    f.registry.utxo.input = ref("99");

    const response =
        await f.approve(officer);

    assert.equal(response.status, 409);

    const record = await f.store.get("OP-001");

    assert.equal(
        record.collectedWitnesses.length,
        0
    );
});

test("live transaction submission endpoint remains disabled", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request(
        "treasurer",
        "/submit",
        {}
    );

    assert.equal(response.status, 404);
});

test("Next eligible signer receives decoded transaction review", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request("officer");

    assert.equal(response.status, 200);

    const result = await response.json();

    assert.equal(result.canSign, true);

    assert.equal(
        result.review.transactionId,
        result.transactionId
    );

    assert.match(
        result.review.feeLovelace,
        /^[0-9]+$/
    );

    assert.ok(
        Array.isArray(
            result.review.transactionBody.inputs
        )
    );

    assert.ok(
        Array.isArray(
            result.review.transactionBody.outputs
        )
    );
});

test("Non-eligible signer cannot retrieve transaction review", async t => {
    const f = await operationHttpFixture(t);

    const response = await f.request("supervisor");

    assert.equal(response.status, 200);

    const result = await response.json();

    assert.equal(result.canSign, false);

    assert.equal(
        Object.hasOwn(result, "review"),
        false
    );

    assert.equal(
        Object.hasOwn(result, "unsignedTx"),
        false
    );
});

test("Queue returns only authorized metadata without signing payload", async t => {
    const f = await operationHttpFixture(t);
    const response = await f.queue("officer");
    assert.equal(response.status, 200);
    const { operations } = await response.json();
    assert.equal(operations.length, 1);
    assert.equal(operations[0].operationId, "OP-001");
    assert.equal(Object.hasOwn(operations[0], "unsignedTx"), false);
    assert.equal(Object.hasOwn(operations[0], "review"), false);
});
test("Queue hides operations from unrelated or premature signers", async t => {
    const f = await operationHttpFixture(t);
    for (const role of ["examiner", "treasurer"]) {
        const response = await f.queue(role);
        assert.equal(response.status, 200);
        assert.deepEqual((await response.json()).operations, []);
    }
});
test("Queue enforces authentication and application policy", async t => {
    const f = await operationHttpFixture(t);
    assert.equal((await f.queue("unknown")).status, 401);
    f.denyAccess();
    assert.deepEqual((await (await f.queue("officer")).json()).operations, []);
});
test("Queue rejects write requests and foreign origins", async t => {
    const f = await operationHttpFixture(t);
    assert.equal((await f.queue("officer", {method: "POST"})).status, 405);
    assert.equal((await f.queue("officer", {headers: {Origin: "http://example.invalid"}})).status, 403);
});
