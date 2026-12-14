import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";

import {
    InstitutionKind,
    createCardanoDeploymentConfig
} from "@evitrace/blockchain-sdk";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

import {
    createSqliteReservations
} from "./blockchain/reservations.mjs";

import {
    createRegistryWorkflow
} from "./blockchain/registry-workflow.mjs";

import {
    createWorkflowCoordinator
} from "./blockchain/workflow-coordinator.mjs";

import {
    createOperationContext
} from "./blockchain/operation-context.mjs";

import {
    createOperationPreparation
} from "./blockchain/operation-preparation.mjs";

import {
    createFundedPreparation
} from "./blockchain/funded-preparation.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Address } =
    requireFromSdk("@meshsdk/core-cst");

const administrator = "11".repeat(28);
const treasury = "22".repeat(28);
const supervisor = "33".repeat(28);

const seed = {
    transactionId: "44".repeat(32),
    outputIndex: 0
};

const collateral = {
    transactionId: "55".repeat(32),
    outputIndex: 0
};

async function fixture(t, { linkRequest = true } = {}) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const deployment = createCardanoDeploymentConfig({
        network: "preprod",

        institutions: [{
            id: "gad",
            kind: InstitutionKind.GovernmentAnalyst,
            administrator,
            treasury,
            seed
        }]
    });

    const gad = deployment.institutions[0];

    const treasuryAddress =
        Address.fromBytes("60" + treasury).toBech32();

    const store = createSqliteTransactions(db);
    const reservations = createSqliteReservations(db);

    let supervisorActive = true;

    const registryWorkflow = createRegistryWorkflow({
        db,
        deployment,

        checkSupervisor: key =>
            key === supervisor && supervisorActive
    });

    const unused = {
        checkApplicationOperation: () => false,
        checkApplicationApplied: () => false,
        applyConfirmedAcceptance() {},
        applyConfirmed() {}
    };

    const workflows = createWorkflowCoordinator({
        store,
        receipts: unused,
        examinations: unused,
        registryWorkflow
    });

    await store.createDraft({
        operationId: "REG-001",
        operationType: "INITIALIZE_REGISTRY",
        subjectId: "GAD"
    });

    if (linkRequest) {
        registryWorkflow.requestChange({
            operationId: "REG-001",
            administratorKeyHash: administrator,
            newSupervisor: supervisor
        });
    }

    let authorized = true;
    let slot = 90;
    let builds = 0;
    let fundingReads = 0;
    let afterBuild = () => {};

    const session = { userId: "TEST-ADMIN" };

    const context = createOperationContext({
        store,
        deployment,
        receipts: unused,
        examinations: unused,
        registryWorkflow,

        walletAuthorization: {
            async requireVerified() {
                if (!authorized) {
                    throw new Error("Wallet authorization revoked");
                }

                return {
                    userId: session.userId,
                    role: "admin",
                    paymentKeyHash: administrator
                };
            }
        },

        checkActiveWallet(role, key) {
            return (
                (role === "admin" && key === administrator) ||
                (role === "treasurer" && key === treasury) ||
                (
                    role === "supervisor" &&
                    key === supervisor &&
                    supervisorActive
                )
            );
        },

        readReviewedAcceptance: () => null,
        checkPreparationPolicy: () => true
    });

    const preparation = createOperationPreparation({
        store,
        workflows,
        deployment
    });

    function utxo(ref, quantity) {
        return {
            input: {
                txHash: ref.transactionId,
                outputIndex: ref.outputIndex
            },

            output: {
                address: treasuryAddress,
                amount: [{
                    unit: "lovelace",
                    quantity
                }]
            }
        };
    }

    const funds = [
        utxo(seed, "20000000"),
        utxo(collateral, "5000000")
    ];

    const calls = [];

    const adapter = {
        provider: {
            async fetchAddressUTxOs(address) {
                if (address === gad.registry.address) {
                    return [];
                }

                assert.equal(address, treasuryAddress);
                fundingReads++;

                return structuredClone(funds);
            }
        },

        createBuilder() {
            builds++;

            const builder = {};

            for (const method of [
                "invalidBefore",
                "invalidHereafter",
                "setNetwork",
                "txInCollateral",
                "changeAddress",
                "selectUtxosFrom",
                "txIn",
                "mintPlutusScriptV3",
                "mint",
                "mintingScript",
                "mintRedeemerValue",
                "txOut",
                "txOutInlineDatumValue",
                "requiredSignerHash",
                "spendingPlutusScriptV3",
                "txInScript",
                "txInInlineDatumPresent",
                "txInRedeemerValue"
            ]) {
                builder[method] = (...args) => {
                    calls.push({ method, args });
                    return builder;
                };
            }

            builder.complete = async () => {
                afterBuild();

                // Synthetic CBOR for offline testing.
                // This transaction must never be submitted.

                return (
                    "84a7" +
                    "0081825820" +
                    seed.transactionId + "00" +
                    "0180" +
                    "0200" +
                    "031896" +
                    "08185a" +
                    "0d81825820" +
                    collateral.transactionId + "00" +
                    "0e82" +
                    "581c" + administrator +
                    "581c" + treasury +
                    "a0f5f6"
                );
            };

            return builder;
        }
    };

    const service = createFundedPreparation({
        store,
        context,
        preparation,
        reservations,
        deployment,
        adapter,
        treasuryAddress,
        collateralRef: collateral,
        registryLockedLovelace: 3000000n,

        readCurrentSlot: async () => slot,

        // Offline test policy only.
        validitySlots: 60,
        minimumRemainingSlots: 20
    });

    return {
        store,
        reservations,
        registryWorkflow,
        service,
        calls,
        funds,

        prepare() {
            return service.prepare(session, "REG-001");
        },

        getBuilds: () => builds,
        getFundingReads: () => fundingReads,

        setAfterBuild(fn) {
            afterBuild = fn;
        },

        revokeWallet() {
            authorized = false;
        },

        setSlot(value) {
            slot = value;
        },

        revokeSupervisor() {
            supervisorActive = false;
        }
    };
}

test("connect real SDK Registry builder to funded preparation", async t => {
    const f = await fixture(t);
    const result = await f.prepare();

    assert.equal(result.status, "AWAITING_SIGNATURES");

    assert.equal(
        Object.hasOwn(result, "unsignedTx"),
        false
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );

    assert.ok(f.calls.some(
        item => item.method === "mint"
    ));

    assert.ok(f.calls.some(
        item =>
            item.method === "invalidBefore" &&
            item.args[0] === 90
    ));

    assert.ok(f.calls.some(
        item =>
            item.method === "invalidHereafter" &&
            item.args[0] === 150
    ));

    const record = await f.store.get("REG-001");

    assert.equal(
        record.expectedState.datum.supervisor,
        supervisor
    );
});

test("funded preparation retry does not rebuild transaction", async t => {
    const f = await fixture(t);

    assert.deepEqual(
        await f.prepare(),
        await f.prepare()
    );

    assert.equal(f.getBuilds(), 1);
    assert.equal(f.getFundingReads(), 1);
});

test("reject unavailable Treasury collateral", async t => {
    const f = await fixture(t);

    f.funds.pop();

    await assert.rejects(
        f.prepare(),
        /Collateral UTxO unavailable/
    );

    assert.equal(
        (await f.store.get("REG-001")).status,
        "DRAFT"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject Treasury collateral reserved by another operation", async t => {
    const f = await fixture(t);

    await f.reservations.reserve("OTHER-OP", [{
        purpose: "collateral",
        reference: collateral
    }]);

    await assert.rejects(
        f.prepare(),
        /Collateral is reserved/
    );

    assert.equal(f.getBuilds(), 0);
});

test("reject revoked wallet after transaction construction", async t => {
    const f = await fixture(t);

    f.setAfterBuild(() => f.revokeWallet());

    await assert.rejects(
        f.prepare(),
        /Wallet authorization revoked/
    );

    assert.equal(
        (await f.store.get("REG-001")).status,
        "DRAFT"
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject transaction with insufficient remaining lifetime", async t => {
    const f = await fixture(t);

    f.setAfterBuild(() => f.setSlot(145));

    await assert.rejects(
        f.prepare(),
        /Insufficient transaction validity remaining/
    );

    assert.equal(
        (await f.reservations.list()).length,
        0
    );
});

test("reject Supervisor revocation during preparation", async t => {
    const f = await fixture(t);

    f.setAfterBuild(() => f.revokeSupervisor());

    await assert.rejects(
        f.prepare(),
        /Application operation mismatch|Pending Registry request required/
    );

    assert.equal(
        (await f.store.get("REG-001")).status,
        "DRAFT"
    );
});

test("expired prepared transaction cannot be returned by retry", async t => {
    const f = await fixture(t);

    await f.prepare();

    f.setSlot(151);

    await assert.rejects(
        f.prepare(),
        /Insufficient transaction validity remaining/
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

import { createGad } from "./server.mjs";

import {
    createOperationRequests
} from "./blockchain/operation-requests.mjs";

import {
    createRegistryActions
} from "./blockchain/funded-preparation.mjs";

async function registryHttpFixture(
    t,
    { enabled = true } = {}
) {
    const f = await fixture(t, {
        linkRequest: false
    });

    let verified = true;

    const adminSession = {
        userId: "TEST-ADMIN",
        sessionId: "admin-session",
        role: "admin"
    };

    const officerSession = {
        userId: "TEST-OFFICER",
        sessionId: "officer-session",
        role: "officer"
    };

    const walletAuthorization = {
        async issue() {
            throw new Error("Not used");
        },

        async verify() {
            throw new Error("Not used");
        },

        async requireVerified(session) {
            if (!verified) {
                throw new Error("Verified wallet required");
            }

            return {
                userId: session.userId,
                role: session.role,

                paymentKeyHash:
                    session.role === "admin"
                        ? administrator
                        : "66".repeat(28)
            };
        }
    };

    const requests = createOperationRequests({
        store: f.store,

        receipts: {
            get: () => null
        },

        examinations: {
            get: () => null
        },

        registryWorkflow: f.registryWorkflow,
        walletAuthorization,

        checkActiveWallet(role, key) {
            return (
                (role === "admin" && key === administrator) ||
                (role === "supervisor" && key === supervisor)
            );
        },

        checkRequestPolicy({ grant, request }) {
            return (
                grant.role === "admin" &&
                request.subjectId === "GAD" &&
                request.operationType === "INITIALIZE_REGISTRY"
            );
        }
    });

    const registryActions = createRegistryActions({
        store: f.store,
        requests,
        fundedPreparation: f.service
    });

    const origin = "http://localhost:5173";

    const app = await createGad({
        mode: "cardano-staging",

        cardanoRuntime: {
            walletAuthorization,
            allowedOrigin: origin,

            ...(enabled ? { registryActions } : {}),

            async authenticate(req) {
                const cookie = req.headers.cookie;

                if (cookie === "test=admin") {
                    return adminSession;
                }

                if (cookie === "test=officer") {
                    return officerSession;
                }

                return null;
            }
        }
    });

    await new Promise(resolve => {
        app.server.listen(
            0,
            "127.0.0.1",
            resolve
        );
    });

    t.after(() => app.close());

    const base =
        "http://127.0.0.1:" +
        app.server.address().port +
        "/api/v1/cardano/registry/requests";

    const input = {
        operationId: "REG-001",
        operationType: "INITIALIZE_REGISTRY",
        targetKeyHash: supervisor
    };

    function request(
        suffix,
        body,
        {
            role = "admin",
            requestOrigin = origin,
            method = "POST"
        } = {}
    ) {
        return fetch(base + suffix, {
            method,

            headers: {
                Origin: requestOrigin,
                "Content-Type": "application/json",
                Cookie: "test=" + role
            },

            ...(method === "POST"
                ? { body: JSON.stringify(body) }
                : {})
        });
    }

    return {
        ...f,
        input,
        request,

        create(options) {
            return request("", input, options);
        },

        prepare(options) {
            return request(
                "/REG-001/prepare",
                {},
                options
            );
        },

        revokeWallet() {
            verified = false;
        }
    };
}

test("HTTP creates and prepares a persistent Registry operation", async t => {
    const f = await registryHttpFixture(t);

    const created = await f.create();

    assert.equal(created.status, 200);
    assert.equal(
        (await created.json()).status,
        "DRAFT"
    );

    const prepared = await f.prepare();

    assert.equal(prepared.status, 200);

    const data = await prepared.json();

    assert.equal(
        data.status,
        "AWAITING_SIGNATURES"
    );

    assert.equal(
        Object.hasOwn(data, "unsignedTx"),
        false
    );

    assert.equal(
        (await f.reservations.list()).length,
        2
    );
});

test("HTTP Registry request retry is idempotent", async t => {
    const f = await registryHttpFixture(t);

    const first = await f.create();
    const second = await f.create();

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);

    assert.deepEqual(
        await first.json(),
        await second.json()
    );

    assert.equal(
        f.registryWorkflow.history().length,
        1
    );
});

test("HTTP rejects unauthenticated Registry creation", async t => {
    const f = await registryHttpFixture(t);

    const response = await f.create({
        role: "unknown"
    });

    assert.equal(response.status, 401);

    assert.equal(
        f.registryWorkflow.history().length,
        0
    );
});

test("HTTP rejects Officer Registry creation", async t => {
    const f = await registryHttpFixture(t);

    assert.equal(
        (await f.create({ role: "officer" })).status,
        403
    );
});

test("HTTP rejects unverified Administrator wallet", async t => {
    const f = await registryHttpFixture(t);

    f.revokeWallet();

    assert.equal(
        (await f.create()).status,
        403
    );
});

test("HTTP rejects cross-origin Registry request", async t => {
    const f = await registryHttpFixture(t);

    const response = await f.create({
        requestOrigin: "http://invalid.example"
    });

    assert.equal(response.status, 403);
});

test("HTTP rejects client-selected Treasury funding", async t => {
    const f = await registryHttpFixture(t);

    assert.equal(
        (await f.create()).status,
        200
    );

    const response = await f.request(
        "/REG-001/prepare",
        {
            collateralRef: {
                transactionId: "ff".repeat(32),
                outputIndex: 0
            }
        }
    );

    assert.equal(response.status, 400);
    assert.equal(f.getBuilds(), 0);
});

test("Registry endpoints remain disabled without runtime service", async t => {
    const f = await registryHttpFixture(t, {
        enabled: false
    });

    assert.equal(
        (await f.create()).status,
        404
    );
});
