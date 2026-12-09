import test from "node:test";
import assert from "node:assert/strict";

import {
    pubKeyAddress,
    serializeAddressObj,
} from "@meshsdk/core";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    buildInitializeSupervisorRegistryTx,
    buildUpdateSupervisorTx,
    serializeSupervisorRegistryDatum,
    encodePlutusData,
} from "../dist/index.js";

// Test fixtures
const ADMINISTRATOR = "11".repeat(28);
const TREASURY = "22".repeat(28);
const SUPERVISOR = "33".repeat(28);
const SEED_TX_HASH = "44".repeat(32);

function createInput() {
    const deployment = createCardanoDeploymentConfig({
        network: "preprod",
        institutions: [
            {
                id: "police-a",
                kind: InstitutionKind.Police,
                administrator: ADMINISTRATOR,
                treasury: TREASURY,
                seed: {
                    transactionId: SEED_TX_HASH,
                    outputIndex: 0,
                },
            },
        ],
    });

    const address = serializeAddressObj(
        pubKeyAddress(TREASURY),
        0
    );

    return {
        institution: deployment.institutions[0],

        initialSupervisor: SUPERVISOR,

        lockedLovelace: 3000000n,

        funding: {
            treasury: TREASURY,
            changeAddress: address,

            fundingUtxos: [
                {
                    input: {
                        txHash: SEED_TX_HASH,
                        outputIndex: 0,
                    },
                    output: {
                        address,
                        amount: [
                            {
                                unit: "lovelace",
                                quantity: "20000000",
                            },
                        ],
                    },
                },
            ],

            collateral: {
                input: {
                    txHash: "55".repeat(32),
                    outputIndex: 0,
                },
                output: {
                    address,
                    amount: [
                        {
                            unit: "lovelace",
                            quantity: "5000000",
                        },
                    ],
                },
            },
        },
    };
}

// Mock transaction builder
function createMockBuilder() {
    const calls = [];
    const builder = {};

    const methods = [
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
        "txInRedeemerValue",
    ];

    for (const method of methods) {
        builder[method] = (...args) => {
            calls.push({
                method,
                args,
            });

            return builder;
        };
    }

    builder.complete = async () => {
        calls.push({
            method: "complete",
            args: [],
        });

        return "deadbeef";
    };

    return {
        builder,
        calls,
    };
}

// Registry initialization tests
test("Build Registry initialization instructions", async () => {
    const input = createInput();
    const { builder, calls } = createMockBuilder();

    const result =
        await buildInitializeSupervisorRegistryTx(
            builder,
            input
        );

    const registry = input.institution.registry;

    assert.equal(result.unsignedTx, "deadbeef");

    assert.equal(
        result.registryPolicyId,
        registry.policyId
    );

    assert.deepEqual(
        result.requiredSigners,
        [ADMINISTRATOR, TREASURY]
    );

    const seedInput = calls.find(
        call => call.method === "txIn"
    );

    assert.equal(seedInput.args[0], SEED_TX_HASH);
    assert.equal(seedInput.args[1], 0);

    const mint = calls.find(
        call => call.method === "mint"
    );

    assert.deepEqual(mint.args, [
        "1",
        registry.policyId,
        registry.registryAssetName,
    ]);

    const output = calls.find(
        call => call.method === "txOut"
    );

    assert.equal(output.args[0], registry.address);

    assert.deepEqual(output.args[1], [
        {
            unit: "lovelace",
            quantity: "3000000",
        },
        {
            unit: registry.registryAssetUnit,
            quantity: "1",
        },
    ]);

    const datum = calls.find(
        call => call.method === "txOutInlineDatumValue"
    );

    assert.deepEqual(datum.args, [
        {
            alternative: 0,
            fields: [SUPERVISOR, 0n],
        },
        "Mesh",
    ]);

    const signers = calls
        .filter(call => call.method === "requiredSignerHash")
        .map(call => call.args[0]);

    assert.deepEqual(
        signers,
        [ADMINISTRATOR, TREASURY]
    );
});

test("Reject supervisor equal to administrator", async () => {
    const input = createInput();
    const { builder } = createMockBuilder();

    input.initialSupervisor = ADMINISTRATOR;

    await assert.rejects(
        () => buildInitializeSupervisorRegistryTx(
            builder,
            input
        ),
        /Supervisor must differ from administrator and treasury/
    );
});

test("Reject missing Registry seed UTxO", async () => {
    const input = createInput();
    const { builder } = createMockBuilder();

    input.funding.fundingUtxos[0].input.txHash =
        "66".repeat(32);

    await assert.rejects(
        () => buildInitializeSupervisorRegistryTx(
            builder,
            input
        ),
        /Registry seed UTxO is missing from treasury funding/
    );
});

test("Reject invalid locked lovelace", async () => {
    const input = createInput();
    const { builder } = createMockBuilder();

    input.lockedLovelace = 0n;

    await assert.rejects(
        () => buildInitializeSupervisorRegistryTx(
            builder,
            input
        ),
        /Locked lovelace must be a positive bigint/
    );
});

// ============================================================
// Registry update test fixtures
// ============================================================

const NEW_SUPERVISOR = "77".repeat(28);

function createUpdateInput() {
    const initialization = createInput();

    const registry =
        initialization.institution.registry;

    const currentDatum = {
        supervisor: SUPERVISOR,
        version: 4n,
    };

    return {
        institution: initialization.institution,

        funding: initialization.funding,

        newSupervisor: NEW_SUPERVISOR,

        registryUtxo: {
            input: {
                txHash: "88".repeat(32),
                outputIndex: 0,
            },
            output: {
                address: registry.address,

                amount: [
                    {
                        unit: "lovelace",
                        quantity: "3000000",
                    },
                    {
                        unit: registry.registryAssetUnit,
                        quantity: "1",
                    },
                ],

                plutusData: encodePlutusData(
                    serializeSupervisorRegistryDatum(
                        currentDatum
                    )
                ),
            },
        },
    };
}

// Registry update tests
test("Build supervisor update instructions", async () => {
    const input = createUpdateInput();
    const { builder, calls } = createMockBuilder();

    const result = await buildUpdateSupervisorTx(
        builder,
        input
    );

    assert.equal(result.unsignedTx, "deadbeef");
    assert.equal(result.previousSupervisor, SUPERVISOR);
    assert.equal(result.newSupervisor, NEW_SUPERVISOR);
    assert.equal(result.previousVersion, 4n);
    assert.equal(result.newVersion, 5n);

    assert.deepEqual(result.requiredSigners, [
        ADMINISTRATOR,
        TREASURY,
    ]);

    const inputs = calls.filter(
        call => call.method === "txIn"
    );

    assert.equal(inputs.length, 2);

    assert.equal(
        inputs[0].args[0],
        "88".repeat(32)
    );

    assert.equal(
        inputs[1].args[0],
        input.funding.fundingUtxos[0].input.txHash
    );

    const mint = calls.find(
        call => call.method === "mint"
    );

    assert.equal(mint, undefined);

    const datum = calls.find(
        call => call.method === "txOutInlineDatumValue"
    );

    assert.deepEqual(datum.args, [
        {
            alternative: 0,
            fields: [NEW_SUPERVISOR, 5n],
        },
        "Mesh",
    ]);

    const output = calls.find(
        call => call.method === "txOut"
    );

    assert.deepEqual(output.args, [
        input.institution.registry.address,
        [
            {
                unit: "lovelace",
                quantity: "3000000",
            },
            {
                unit: input.institution.registry.registryAssetUnit,
                quantity: "1",
            },
        ],
    ]);
});

test("Reject unchanged supervisor", async () => {
    const input = createUpdateInput();
    const { builder } = createMockBuilder();

    input.newSupervisor = SUPERVISOR;

    await assert.rejects(
        () => buildUpdateSupervisorTx(builder, input),
        /New supervisor must differ from current supervisor/
    );
});

test("Reject decreasing Registry locked ADA", async () => {
    const input = createUpdateInput();
    const { builder } = createMockBuilder();

    input.lockedLovelace = 2000000n;

    await assert.rejects(
        () => buildUpdateSupervisorTx(builder, input),
        /Registry locked lovelace cannot decrease/
    );
});

test("Reject incorrect Registry NFT", async () => {
    const input = createUpdateInput();
    const { builder } = createMockBuilder();

    input.registryUtxo.output.amount[1].quantity = "2";

    await assert.rejects(
        () => buildUpdateSupervisorTx(builder, input),
        /State UTxO must contain exactly one expected NFT/
    );
});

test("Reject missing Registry inline datum", async () => {
    const input = createUpdateInput();
    const { builder } = createMockBuilder();

    delete input.registryUtxo.output.plutusData;

    await assert.rejects(
        () => buildUpdateSupervisorTx(builder, input),
        /State UTxO must contain an inline datum/
    );
});