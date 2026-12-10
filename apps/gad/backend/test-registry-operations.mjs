import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    serializeSupervisorRegistryDatum,
    encodePlutusData
} from "@evitrace/blockchain-sdk";

import {
    buildGadRegistryOperation
} from "./blockchain/registry.mjs";

const administrator = "22".repeat(28);
const treasury = "11".repeat(28);
const supervisor = "33".repeat(28);
const newSupervisor = "44".repeat(28);

const treasuryAddress =
    "addr_test1vqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygxrcya6";

const deployment = createCardanoDeploymentConfig({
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
            administrator,
            treasury,
            seed: {
                transactionId: "55".repeat(32),
                outputIndex: 0
            }
        }
    ]
});

const gad = deployment.institutions.find(
    item => item.id === "gad"
);

function utxo(byte, quantity) {
    return {
        input: {
            txHash: byte.repeat(32),
            outputIndex: 0
        },
        output: {
            address: treasuryAddress,
            amount: [
                { unit: "lovelace", quantity }
            ]
        }
    };
}

function fixture(initializing = true) {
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
        "txInRedeemerValue"
    ];

    for (const method of methods) {
        builder[method] = (...args) => {
            calls.push({ method, args });
            return builder;
        };
    }

    builder.complete = async () => "deadbeef";

    const registryUtxo = {
        input: {
            txHash: "88".repeat(32),
            outputIndex: 0
        },
        output: {
            address: gad.registry.address,

            amount: [
                {
                    unit: "lovelace",
                    quantity: "3000000"
                },
                {
                    unit: gad.registry.registryAssetUnit,
                    quantity: "1"
                }
            ],

            plutusData: encodePlutusData(
                serializeSupervisorRegistryDatum({
                    supervisor,
                    version: 4n
                })
            )
        }
    };

    const provider = {
        async fetchAddressUTxOs() {
            return initializing ? [] : [registryUtxo];
        }
    };

    const options = {
        adapter: {
            provider,
            createBuilder: () => builder
        },

        deployment,
        administrator,
        newSupervisor,

        operationType: initializing
            ? "INITIALIZE_REGISTRY"
            : "REPLACE_SUPERVISOR",

        expectedRegistryRef: registryUtxo.input,
        lockedLovelace: 3000000n,

        funding: {
            treasury,
            changeAddress: treasuryAddress,

            fundingUtxos: [
                utxo(
                    initializing ? "55" : "66",
                    "30000000"
                )
            ],

            collateral:
                utxo("77", "10000000")
        }
    };

    return {
        options,
        calls,
        registryUtxo
    };
}

test("construct Supervisor Registry initialization", async () => {
    const f = fixture();

    const result =
        await buildGadRegistryOperation(f.options);

    assert.deepEqual(
        result.requiredSigners,
        [administrator, treasury]
    );

    assert.equal(
        result.expectedState.datum.supervisor,
        newSupervisor
    );

    assert.equal(
        result.expectedState.datum.version,
        0n
    );

    assert.ok(
        f.calls.some(call => call.method === "mint")
    );

    assert.equal(
        result.reservationEntries[0].purpose,
        "registry-seed"
    );
});

test("construct Supervisor replacement", async () => {
    const f = fixture(false);

    const result =
        await buildGadRegistryOperation(f.options);

    assert.equal(
        result.previousState.supervisor,
        supervisor
    );

    assert.equal(
        result.expectedState.datum.supervisor,
        newSupervisor
    );

    assert.equal(
        result.expectedState.datum.version,
        5n
    );

    assert.equal(
        f.calls.some(call => call.method === "mint"),
        false
    );

    assert.ok(
        result.reservationEntries.some(
            item => item.purpose === "registry-state"
        )
    );
});

test("reject incorrect Administrator", async () => {
    const f = fixture();

    f.options.administrator = "ff".repeat(28);

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Incorrect institutional administrator/
    );
});

test("reject incorrect Treasury", async () => {
    const f = fixture();

    f.options.funding.treasury = "ff".repeat(28);

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Incorrect institutional Treasury/
    );
});

test("reject missing Registry seed", async () => {
    const f = fixture();

    f.options.funding.fundingUtxos[0] =
        utxo("66", "30000000");

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Registry seed missing/
    );
});

test("reject Registry seed as collateral", async () => {
    const f = fixture();

    f.options.funding.collateral =
        utxo("55", "10000000");

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Registry seed cannot be collateral/
    );
});

test("prevent duplicate Registry initialization", async () => {
    const f = fixture();

    f.options.adapter.provider.fetchAddressUTxOs =
        async () => [f.registryUtxo];

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Registry already exists/
    );
});

test("reject stale Registry replacement request", async () => {
    const f = fixture(false);

    f.options.expectedRegistryRef = {
        txHash: "ff".repeat(32),
        outputIndex: 0
    };

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Registry changed/
    );
});

test("reject unchanged Supervisor", async () => {
    const f = fixture(false);

    f.options.newSupervisor = supervisor;

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /New supervisor must differ/
    );
});

test("prevent Registry seed funding a replacement", async () => {
    const f = fixture(false);

    f.options.funding.fundingUtxos[0] =
        utxo("55", "30000000");

    await assert.rejects(
        buildGadRegistryOperation(f.options),
        /Registry seed cannot fund replacement/
    );
});
