import test from "node:test";
import assert from "node:assert/strict";

import {
    generateKeyPairSync,
    sign
} from "node:crypto";

import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import {
    mkdtempSync,
    rmSync
} from "node:fs";

import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    getTransactionBodyHash,
    verifyRequiredSignatures
} from "@evitrace/blockchain-sdk";

import {
    createSqliteTransactions
} from "./blockchain/transactions.mjs";

// Resolve the exact dependency used by the shared SDK.
// Test-only access: no additional package installation.

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const cryptoModule = await import(
    pathToFileURL(
        requireFromSdk.resolve("@meshsdk/core-cst")
    ).href
);

const Crypto =
    cryptoModule.Crypto ?? cryptoModule.default?.Crypto;

assert.ok(Crypto, "SDK Crypto interface unavailable");

await Crypto.ready();

function createSigner() {
    const { publicKey, privateKey } =
        generateKeyPairSync("ed25519");

    const publicKeyHex = publicKey.export({
        type: "spki",
        format: "der"
    }).subarray(-32).toString("hex");

    const keyHash = Crypto.Ed25519PublicKey
        .fromHex(publicKeyHex)
        .hash()
        .hex();

    return {
        publicKeyHex,
        privateKey,
        keyHash
    };
}

// Temporary identities for offline testing only.

const officer = createSigner();
const supervisor = createSigner();
const treasury = createSigner();
const administrator = createSigner();

function createUnsignedTransaction(
    signers,
    fee = "00"
) {
    const count = signers.length;

    assert.ok(count === 2 || count === 3);

    const body =
        "a4" +
        "0080" +
        "0180" +
        "02" + fee +
        "0e" +
        (0x80 + count).toString(16) +
        signers.map(
            signer => "581c" + signer.keyHash
        ).join("");

    return "84" + body + "a0" + "f5" + "f6";
}

function createPartialWitness(signer, unsignedTx) {
    const transactionId =
        getTransactionBodyHash(unsignedTx);

    const signature = sign(
        null,
        Buffer.from(transactionId, "hex"),
        signer.privateKey
    ).toString("hex");

    return (
        "a10081825820" +
        signer.publicKeyHex +
        "5840" +
        signature
    );
}

async function prepare(
    store,
    signers = [officer, supervisor, treasury],
    operationType = "ACCEPT_EVIDENCE"
) {
    const unsignedTx =
        createUnsignedTransaction(signers);

    await store.createDraft({
        operationId: "OP-REAL-001",
        operationType,
        subjectId: "EV-001"
    });

    const record = await store.prepare(
        "OP-REAL-001",
        {
            unsignedTx,
            requiredSigners: signers.map(
                signer => signer.keyHash
            ),
            expectedState: {
                version: 2n
            }
        }
    );

    return { unsignedTx, record };
}

async function fixture(t) {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    // No fake SDK supplied.
    const store = createSqliteTransactions(db);

    const { unsignedTx, record } =
        await prepare(store);

    return { store, unsignedTx, record };
}

function add(store, signer, unsignedTx) {
    return store.addWitness("OP-REAL-001", {
        expectedSigner: signer.keyHash,
        witnessCbor: createPartialWitness(
            signer,
            unsignedTx
        )
    });
}

test("persist actual Cardano transaction body hash", async t => {
    const f = await fixture(t);

    assert.equal(
        f.record.expectedTxId,
        getTransactionBodyHash(f.unsignedTx)
    );

    assert.equal(
        f.record.status,
        "AWAITING_SIGNATURES"
    );
});

test("verify actual Officer cryptographic witness", async t => {
    const f = await fixture(t);

    const result = await add(
        f.store,
        officer,
        f.unsignedTx
    );

    assert.equal(
        result.collectedWitnesses.length,
        1
    );

    assert.equal(
        result.missingSigners.length,
        2
    );

    const verified =
        await verifyRequiredSignatures(
            result.signedTx
        );

    assert.deepEqual(
        verified.signedBy,
        [officer.keyHash]
    );
});

test("merge three real independent signatures", async t => {
    const f = await fixture(t);

    await add(f.store, officer, f.unsignedTx);
    await add(f.store, supervisor, f.unsignedTx);

    const result = await add(
        f.store,
        treasury,
        f.unsignedTx
    );

    assert.equal(
        result.status,
        "READY_FOR_SUBMISSION"
    );

    const verified =
        await verifyRequiredSignatures(
            result.signedTx
        );

    assert.equal(verified.isComplete, true);
    assert.equal(verified.signedBy.length, 3);
    assert.equal(verified.missingSigners.length, 0);

    assert.equal(
        getTransactionBodyHash(result.signedTx),
        getTransactionBodyHash(f.unsignedTx)
    );
});

test("reject real signature for a different transaction", async t => {
    const f = await fixture(t);

    const modifiedTx = createUnsignedTransaction(
        [officer, supervisor, treasury],
        "01"
    );

    const witness = createPartialWitness(
        officer,
        modifiedTx
    );

    await assert.rejects(
        f.store.addWitness("OP-REAL-001", {
            expectedSigner: officer.keyHash,
            witnessCbor: witness
        }),
        /Invalid transaction signature/
    );

    const record =
        await f.store.get("OP-REAL-001");

    assert.equal(
        record.collectedWitnesses.length,
        0
    );
});

test("reject actual signature from wrong authorized wallet", async t => {
    const f = await fixture(t);

    const witness = createPartialWitness(
        supervisor,
        f.unsignedTx
    );

    await assert.rejects(
        f.store.addWitness("OP-REAL-001", {
            expectedSigner: officer.keyHash,
            witnessCbor: witness
        }),
        /Unexpected witness signer/
    );
});

test("reject tampered cryptographic signature", async t => {
    const f = await fixture(t);

    const witness = createPartialWitness(
        officer,
        f.unsignedTx
    );

    const lastByte = witness.slice(-2);

    const tampered =
        witness.slice(0, -2) +
        (lastByte === "00" ? "01" : "00");

    await assert.rejects(
        f.store.addWitness("OP-REAL-001", {
            expectedSigner: officer.keyHash,
            witnessCbor: tampered
        })
    );

    const record =
        await f.store.get("OP-REAL-001");

    assert.equal(
        record.collectedWitnesses.length,
        0
    );
});

test("collect real signatures concurrently", async t => {
    const f = await fixture(t);

    await Promise.all([
        add(f.store, officer, f.unsignedTx),
        add(f.store, supervisor, f.unsignedTx),
        add(f.store, treasury, f.unsignedTx)
    ]);

    const record =
        await f.store.get("OP-REAL-001");

    assert.equal(
        record.status,
        "READY_FOR_SUBMISSION"
    );

    assert.equal(
        record.collectedWitnesses.length,
        3
    );

    const verified =
        await verifyRequiredSignatures(
            record.signedTx
        );

    assert.equal(verified.isComplete, true);
});

test("verify two-signature Registry authorization", async t => {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    const store = createSqliteTransactions(db);

    const { unsignedTx } = await prepare(
        store,
        [administrator, treasury],
        "REPLACE_SUPERVISOR"
    );

    const first = await add(
        store,
        administrator,
        unsignedTx
    );

    assert.equal(
        first.status,
        "AWAITING_SIGNATURES"
    );

    const second = await add(
        store,
        treasury,
        unsignedTx
    );

    assert.equal(
        second.status,
        "READY_FOR_SUBMISSION"
    );

    const verified =
        await verifyRequiredSignatures(
            second.signedTx
        );

    assert.equal(verified.isComplete, true);
    assert.equal(verified.signedBy.length, 2);
});

test("persist and recover real cryptographic witnesses", async () => {
    const dir = mkdtempSync(
        join(tmpdir(), "gad-real-signatures-")
    );

    const file = join(dir, "test.sqlite");

    try {
        const first = new DatabaseSync(file);

        let unsignedTx;

        try {
            const store =
                createSqliteTransactions(first);

            ({ unsignedTx } = await prepare(store));

            await add(store, officer, unsignedTx);
        } finally {
            first.close();
        }

        const second = new DatabaseSync(file);

        try {
            const store =
                createSqliteTransactions(second);

            const recovered =
                await store.get("OP-REAL-001");

            assert.equal(
                recovered.collectedWitnesses.length,
                1
            );

            await add(
                store,
                supervisor,
                unsignedTx
            );

            const result = await add(
                store,
                treasury,
                unsignedTx
            );

            assert.equal(
                result.status,
                "READY_FOR_SUBMISSION"
            );

            const verified =
                await verifyRequiredSignatures(
                    result.signedTx
                );

            assert.equal(
                verified.isComplete,
                true
            );
        } finally {
            second.close();
        }
    } finally {
        rmSync(dir, {
            recursive: true,
            force: true
        });
    }
});

async function readyFixture(t) {
    const f = await fixture(t);

    await add(f.store, officer, f.unsignedTx);
    await add(f.store, supervisor, f.unsignedTx);
    await add(f.store, treasury, f.unsignedTx);

    return f;
}

function submissionProvider(expectedTxId) {
    const calls = [];

    return {
        calls,

        async submitTx(cbor) {
            calls.push(cbor);

            const verified =
                await verifyRequiredSignatures(cbor);

            assert.equal(verified.isComplete, true);

            assert.equal(
                getTransactionBodyHash(cbor),
                expectedTxId
            );

            return expectedTxId;
        }
    };
}

// Mock preflight and provider for offline tests only.
const testPreflight = async () => true;

test("prevent submission before all signatures", async t => {
    const f = await fixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    await assert.rejects(
        f.store.submit("OP-REAL-001", {
            provider,
            preflight: testPreflight
        }),
        /Operation is not ready/
    );

    assert.equal(provider.calls.length, 0);
});

test("require submission preflight", async t => {
    const f = await readyFixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    await assert.rejects(
        f.store.submit("OP-REAL-001", { provider }),
        /Submission preflight required/
    );

    assert.equal(provider.calls.length, 0);
});

test("reject failed submission preflight", async t => {
    const f = await readyFixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    await assert.rejects(
        f.store.submit("OP-REAL-001", {
            provider,
            preflight: async () => false
        }),
        /Submission preflight failed/
    );

    assert.equal(provider.calls.length, 0);

    assert.equal(
        (await f.store.get("OP-REAL-001")).status,
        "READY_FOR_SUBMISSION"
    );
});

test("submit fully authorized transaction through SDK", async t => {
    const f = await readyFixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    const result = await f.store.submit(
        "OP-REAL-001",
        {
            provider,
            preflight: testPreflight
        }
    );

    assert.equal(result.status, "SUBMITTED");

    assert.equal(
        result.submittedTxId,
        f.record.expectedTxId
    );

    assert.equal(provider.calls.length, 1);

    assert.equal(
        provider.calls[0],
        result.signedTx
    );
});

test("prevent duplicate transaction submission", async t => {
    const f = await readyFixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    const options = {
        provider,
        preflight: testPreflight
    };

    await f.store.submit("OP-REAL-001", options);

    await assert.rejects(
        f.store.submit("OP-REAL-001", options)
    );

    assert.equal(provider.calls.length, 1);
});

test("prevent concurrent duplicate submission", async t => {
    const f = await readyFixture(t);

    const provider = submissionProvider(
        f.record.expectedTxId
    );

    const options = {
        provider,
        preflight: testPreflight
    };

    const results = await Promise.allSettled([
        f.store.submit("OP-REAL-001", options),
        f.store.submit("OP-REAL-001", options)
    ]);

    assert.equal(
        results.filter(
            item => item.status === "fulfilled"
        ).length,
        1
    );

    assert.equal(provider.calls.length, 1);
});

test("preserve transaction after submission timeout", async t => {
    const f = await readyFixture(t);

    let calls = 0;

    const provider = {
        async submitTx() {
            calls++;
            throw new Error("Simulated network timeout");
        }
    };

    const options = {
        provider,
        preflight: testPreflight
    };

    const result = await f.store.submit(
        "OP-REAL-001",
        options
    );

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );

    assert.equal(
        result.expectedTxId,
        f.record.expectedTxId
    );

    assert.equal(
        result.unsignedTx,
        f.unsignedTx
    );

    assert.equal(
        result.collectedWitnesses.length,
        3
    );

    await assert.rejects(
        f.store.submit("OP-REAL-001", options)
    );

    assert.equal(calls, 1);
});

test("handle unexpected provider transaction ID", async t => {
    const f = await readyFixture(t);

    const provider = {
        async submitTx() {
            return "ff".repeat(32);
        }
    };

    const result = await f.store.submit(
        "OP-REAL-001",
        {
            provider,
            preflight: testPreflight
        }
    );

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );

    assert.equal(
        result.expectedTxId,
        f.record.expectedTxId
    );
});

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    serializeEvidenceDatum,
    encodePlutusData
} from "@evitrace/blockchain-sdk";

const confirmationDeployment =
    createCardanoDeploymentConfig({
        network: "preprod",
        institutions: [
            ["police-a", InstitutionKind.Police],
            ["police-b", InstitutionKind.Police],
            ["gad", InstitutionKind.GovernmentAnalyst]
        ].map(([id, kind], i) => ({
            id,
            kind,
            administrator:
                (i + 1).toString(16).padStart(2, "0").repeat(28),
            treasury: i === 2
                ? treasury.keyHash
                : (i + 11).toString(16).padStart(2, "0").repeat(28),
            seed: {
                transactionId:
                    (i + 21).toString(16).padStart(2, "0").repeat(32),
                outputIndex: 0
            }
        }))
    });

async function confirmationFixture(t, uncertain = false) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());

    const store = createSqliteTransactions(db);

    const required = [officer, supervisor, treasury];

    const unsignedTx =
        createUnsignedTransaction(required);

    const datum = {
        assetName: "61".repeat(32),
        caseLinkCommitment: "62".repeat(32),
        evidenceCommitment: "63".repeat(32),
        custodian: treasury.keyHash,
        assignedExaminer: null,
        pendingRecipient: null,
        reportCommitment: null,
        eventCommitment: "64".repeat(32),
        version: 2n
    };

    const expectedState = {
        address: confirmationDeployment.evidence.address,
        assetUnit:
            confirmationDeployment.evidence.policyId +
            datum.assetName,
        datum
    };

    await store.createDraft({
        operationId: "OP-REAL-001",
        operationType: "ACCEPT_EVIDENCE",
        subjectId: "EV-001"
    });

    const record = await store.prepare(
        "OP-REAL-001",
        {
            unsignedTx,
            requiredSigners: required.map(
                item => item.keyHash
            ),
            expectedState
        }
    );

    for (const signer of required) {
        await add(store, signer, unsignedTx);
    }

    const provider = {
        async submitTx() {
            if (uncertain) {
                throw new Error("Simulated timeout");
            }

            return record.expectedTxId;
        }
    };

    await store.submit("OP-REAL-001", {
        provider,
        preflight: testPreflight
    });

    const observation = {
        transactionId: record.expectedTxId,
        confirmations: 5,
        validContract: true,
        outputs: [{
            input: {
                txHash: record.expectedTxId,
                outputIndex: 0
            },
            output: {
                address: expectedState.address,
                amount: [
                    {
                        unit: "lovelace",
                        quantity: "3000000"
                    },
                    {
                        unit: expectedState.assetUnit,
                        quantity: "1"
                    }
                ],
                plutusData: encodePlutusData(
                    serializeEvidenceDatum(datum)
                )
            }
        }]
    };

    return {
        store,
        observation,
        datum
    };
}

function reconcile(f, observation) {
    return f.store.reconcile("OP-REAL-001", {
        observeTransaction: async () => observation,
        minimumConfirmations: 3
    });
}

test("unobserved transaction remains pending", async t => {
    const f = await confirmationFixture(t);

    const result = await reconcile(f, null);

    assert.equal(result.status, "SUBMITTED");
});

test("wait for sufficient confirmations", async t => {
    const f = await confirmationFixture(t);

    f.observation.confirmations = 1;

    const result = await reconcile(f, f.observation);

    assert.equal(result.status, "SUBMITTED");
});

test("verify expected confirmed Evidence output", async t => {
    const f = await confirmationFixture(t);

    const result = await reconcile(f, f.observation);

    assert.equal(result.status, "CONFIRMED");

    assert.equal(
        result.confirmedOutput.datum.custodian,
        treasury.keyHash
    );

    assert.equal(
        result.confirmedOutput.datum.version,
        "2"
    );

    assert.equal(
        result.confirmedOutput.datum.pendingRecipient,
        null
    );
});

test("reject confirmation of unrelated transaction", async t => {
    const f = await confirmationFixture(t);

    f.observation.transactionId = "ff".repeat(32);

    const result = await reconcile(f, f.observation);

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );
});

test("reject unsuccessful script execution", async t => {
    const f = await confirmationFixture(t);

    f.observation.validContract = false;

    const result = await reconcile(f, f.observation);

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );
});

test("reject incorrect confirmed contract address", async t => {
    const f = await confirmationFixture(t);

    f.observation.outputs[0].output.address =
        "incorrect-address";

    const result = await reconcile(f, f.observation);

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );
});

test("reject incorrect confirmed NFT quantity", async t => {
    const f = await confirmationFixture(t);

    f.observation.outputs[0].output.amount[1].quantity =
        "2";

    const result = await reconcile(f, f.observation);

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );
});

test("reject unexpected confirmed datum", async t => {
    const f = await confirmationFixture(t);

    f.observation.outputs[0].output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...f.datum,
                version: 3n
            })
        );

    const result = await reconcile(f, f.observation);

    assert.equal(
        result.status,
        "RECONCILIATION_REQUIRED"
    );
});

test("recover confirmed transaction after submission timeout", async t => {
    const f = await confirmationFixture(t, true);

    const before = await f.store.get("OP-REAL-001");

    assert.equal(
        before.status,
        "RECONCILIATION_REQUIRED"
    );

    const result = await reconcile(f, f.observation);

    assert.equal(result.status, "CONFIRMED");

    assert.equal(
        result.expectedTxId,
        before.expectedTxId
    );
});

test("provider outage does not mark transaction failed", async t => {
    const f = await confirmationFixture(t);

    await assert.rejects(
        f.store.reconcile("OP-REAL-001", {
            minimumConfirmations: 3,
            observeTransaction: async () => {
                throw new Error("Provider unavailable");
            }
        }),
        /Provider unavailable/
    );

    assert.equal(
        (await f.store.get("OP-REAL-001")).status,
        "SUBMITTED"
    );
});

test("repeated confirmed reconciliation is idempotent", async t => {
    const f = await confirmationFixture(t);

    const first = await reconcile(f, f.observation);
    const second = await reconcile(f, f.observation);

    assert.deepEqual(first, second);
});
