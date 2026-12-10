import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    serializeSupervisorRegistryDatum,
    serializeEvidenceDatum,
    encodePlutusData,
    toAssetUnit
} from "@evitrace/blockchain-sdk";

import {
    buildGadEvidenceOperation
} from "./blockchain/evidence.mjs";

const treasury = "11".repeat(28);
const officer = "44".repeat(28);
const supervisor = "33".repeat(28);
const examiner = "55".repeat(28);

const treasuryAddress =
    "addr_test1vqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygxrcya6";

const deployment = createCardanoDeploymentConfig({
    network: "preprod",
    institutions: [
        {
            id: "police-a",
            kind: InstitutionKind.Police,
            administrator: "01".repeat(28),
            treasury: "12".repeat(28),
            seed: {
                transactionId: "21".repeat(32),
                outputIndex: 0
            }
        },
        {
            id: "police-b",
            kind: InstitutionKind.Police,
            administrator: "02".repeat(28),
            treasury: "13".repeat(28),
            seed: {
                transactionId: "22".repeat(32),
                outputIndex: 0
            }
        },
        {
            id: "gad",
            kind: InstitutionKind.GovernmentAnalyst,
            administrator: "03".repeat(28),
            treasury,
            seed: {
                transactionId: "23".repeat(32),
                outputIndex: 0
            }
        }
    ]
});

const gad = deployment.institutions.find(
    item => item.id === "gad"
);

const policeB = deployment.institutions.find(
    item => item.id === "police-b"
);

const assetId = {
    policyId: deployment.evidence.policyId,
    assetName: "61".repeat(32)
};

function utxo(byte, address, amount, plutusData) {
    return {
        input: {
            txHash: byte.repeat(32),
            outputIndex: 0
        },
        output: {
            address,
            amount,
            ...(plutusData ? { plutusData } : {})
        }
    };
}

// Follow the official SDK's mock-builder approach.

function mockBuilder() {
    const calls = [];
    const builder = {};

    const methods = [
        "setNetwork",
        "txInCollateral",
        "changeAddress",
        "selectUtxosFrom",
        "txIn",
        "readOnlyTxInReference",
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

    return { builder, calls };
}

function fixture(
    operationType = "ACCEPT_EVIDENCE",
    overrides = {}
) {
    const accepting =
        operationType === "ACCEPT_EVIDENCE";

    const reporting =
        operationType === "RECORD_REPORT";

    const current = {
        assetName: assetId.assetName,
        caseLinkCommitment: "71".repeat(32),
        evidenceCommitment: "72".repeat(32),
        custodian: accepting
            ? policeB.institution.treasury
            : treasury,
        pendingRecipient: accepting
            ? treasury
            : null,
        assignedExaminer: reporting
            ? examiner
            : null,
        reportCommitment: null,
        eventCommitment: "73".repeat(32),
        version: 2n,
        ...overrides
    };

    const registryUtxo = utxo(
        "81",
        gad.registry.address,
        [
            { unit: "lovelace", quantity: "3000000" },
            {
                unit: gad.registry.registryAssetUnit,
                quantity: "1"
            }
        ],
        encodePlutusData(
            serializeSupervisorRegistryDatum({
                supervisor,
                version: 1n
            })
        )
    );

    const evidenceUtxo = utxo(
        "82",
        deployment.evidence.address,
        [
            { unit: "lovelace", quantity: "4000000" },
            {
                unit: toAssetUnit(assetId),
                quantity: "1"
            }
        ],
        encodePlutusData(
            serializeEvidenceDatum(current)
        )
    );

    const { builder, calls } = mockBuilder();

    const adapter = {
        provider: {
            async fetchAddressUTxOs(address, unit) {
                if (
                    address === gad.registry.address &&
                    unit === gad.registry.registryAssetUnit
                ) {
                    return [registryUtxo];
                }

                if (
                    address === deployment.evidence.address &&
                    unit === toAssetUnit(assetId)
                ) {
                    return [evidenceUtxo];
                }

                return [];
            }
        },

        createBuilder() {
            return builder;
        }
    };

    const options = {
        adapter,
        deployment,
        operationType,
        assetId,
        expectedEvidenceRef: evidenceUtxo.input,
        expectedRegistryRef: registryUtxo.input,
        officer,
        examiner,
        eventCommitment: "74".repeat(32),
        reportCommitment: "75".repeat(32),

        funding: {
            treasury,
            changeAddress: treasuryAddress,

            fundingUtxos: [
                utxo("83", treasuryAddress, [
                    {
                        unit: "lovelace",
                        quantity: "30000000"
                    }
                ])
            ],

            collateral: utxo("84", treasuryAddress, [
                {
                    unit: "lovelace",
                    quantity: "10000000"
                }
            ])
        }
    };

    return { options, calls, current };
}

test("build actual SDK acceptance instructions", async () => {
    const f = fixture();

    const result = await buildGadEvidenceOperation(
        f.options
    );

    assert.equal(result.unsignedTx, "deadbeef");
    assert.equal(result.expectedState.datum.custodian, treasury);
    assert.equal(result.expectedState.datum.pendingRecipient, null);
    assert.equal(result.expectedState.datum.version, 3n);

    assert.deepEqual(
        result.requiredSigners,
        [officer, supervisor, treasury]
    );

    assert.equal(result.reservationEntries.length, 3);

    assert.ok(
        f.calls.some(
            call => call.method === "readOnlyTxInReference"
        )
    );
});

test("build actual SDK examiner assignment instructions", async () => {
    const f = fixture("ASSIGN_EXAMINER");

    const result = await buildGadEvidenceOperation(
        f.options
    );

    assert.equal(
        result.expectedState.datum.assignedExaminer,
        examiner
    );

    assert.deepEqual(
        result.requiredSigners,
        [officer, supervisor, treasury]
    );
});

test("build actual SDK report recording instructions", async () => {
    const f = fixture("RECORD_REPORT");

    const result = await buildGadEvidenceOperation(
        f.options
    );

    assert.equal(
        result.expectedState.datum.reportCommitment,
        f.options.reportCommitment
    );

    assert.deepEqual(
        result.requiredSigners,
        [examiner, supervisor, treasury]
    );
});

test("reject evidence not held by Police B", async () => {
    const f = fixture("ACCEPT_EVIDENCE", {
        custodian: "12".repeat(28)
    });

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Evidence is not held by Police B/
    );
});

test("reject transfer not intended for GAD", async () => {
    const f = fixture("ACCEPT_EVIDENCE", {
        pendingRecipient: "12".repeat(28)
    });

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Evidence transfer is not intended for GAD/
    );
});

test("reject stale Evidence reference", async () => {
    const f = fixture();

    f.options.expectedEvidenceRef = {
        txHash: "ff".repeat(32),
        outputIndex: 0
    };

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Evidence state changed/
    );
});

test("reject stale Supervisor Registry reference", async () => {
    const f = fixture();

    f.options.expectedRegistryRef = {
        txHash: "ff".repeat(32),
        outputIndex: 0
    };

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Supervisor Registry changed/
    );
});

test("prevent reassignment of confirmed examiner", async () => {
    const f = fixture("ASSIGN_EXAMINER", {
        assignedExaminer: examiner
    });

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Examiner assignment is already locked/
    );
});

test("reject report from unassigned examiner", async () => {
    const f = fixture("RECORD_REPORT");

    f.options.examiner = "56".repeat(28);

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Only the assigned examiner/
    );
});

test("reject missing event commitment", async () => {
    const f = fixture();

    delete f.options.eventCommitment;

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Invalid commitment/
    );
});

test("prevent spending reserved Registry seed", async () => {
    const f = fixture();

    f.options.funding.fundingUtxos[0].input = {
        txHash: gad.seed.transactionId,
        outputIndex: gad.seed.outputIndex
    };

    await assert.rejects(
        buildGadEvidenceOperation(f.options),
        /Registry seed cannot fund/
    );
});

import {
    createGadPreflight,
    verifyValidityInterval
} from "./blockchain/preflight.mjs";

function preflightTransaction({
    expiry = true,
    start = true
} = {}) {
    function refs(items) {
        return (128 + items.length).toString(16) +
            items.map(byte =>
                "825820" + byte.repeat(32) + "00"
            ).join("");
    }

    const signers =
        [officer, supervisor, treasury];

    const required =
        "83" + signers.map(hash =>
            "581c" + hash
        ).join("");

    const body =
        (166 + Number(expiry) + Number(start))
            .toString(16) +
        "00" + refs(["82", "83"]) +
        "0180" +
        "0200" +
        (expiry ? "031896" : "") +
        (start ? "08185a" : "") +
        "0d" + refs(["84"]) +
        "0e" + required +
        "12" + refs(["81"]);

    return "84" + body + "a0f5f6";
}

async function preflightFixture() {
    const f = fixture();

    const plan =
        await buildGadEvidenceOperation(f.options);

    const record = {
        ...plan,
        operationId: "OP-PREFLIGHT-01",
        status: "READY_FOR_SUBMISSION",
        atomicPreparation: true,
        unsignedTx: preflightTransaction(),
        referenceInputs: [
            plan.registryReference
        ]
    };

    const rows = plan.reservationEntries.map(
        entry => ({
            ...entry.reference,
            purpose: entry.purpose,
            operationId: record.operationId
        })
    );

    const original =
        f.options.adapter.provider.fetchAddressUTxOs;

    let funding = [
        ...f.options.funding.fundingUtxos,
        f.options.funding.collateral
    ];

    let slot = 100;
    let revokedRole = null;
    let operationApproved = true;
    let staleEvidence = false;
    let staleRegistry = false;

    const provider = {
        async fetchAddressUTxOs(address, unit) {
            if (address === treasuryAddress) {
                return structuredClone(funding);
            }

            const outputs = structuredClone(
                await original(address, unit)
            );

            if (
                outputs.length &&
                (
                    staleEvidence &&
                    address === deployment.evidence.address ||
                    staleRegistry &&
                    address === gad.registry.address
                )
            ) {
                outputs[0].input.txHash =
                    "99".repeat(32);
            }

            return outputs;
        }
    };

    const preflight = createGadPreflight({
        provider,
        deployment,
        treasuryAddress,

        reservations: {
            list: async () => rows
        },

        readCurrentSlot: async () => slot,

        checkSignerAuthorization:
            async ({ role }) =>
                role !== revokedRole,

        checkApplicationOperation:
            async () => operationApproved
    });

    return {
        record,
        rows,
        run: () => preflight(record),

        spendFunding() {
            funding = funding.slice(1);
        },

        spendCollateral() {
            funding = funding.slice(0, 1);
        },

        changeEvidence() {
            staleEvidence = true;
        },

        changeRegistry() {
            staleRegistry = true;
        },

        revoke(role) {
            revokedRole = role;
        },

        cancelOperation() {
            operationApproved = false;
        },

        setSlot(value) {
            slot = value;
        }
    };
}

test("preflight accepts unchanged authorized state", async () => {
    const f = await preflightFixture();
    assert.equal(await f.run(), true);
});

test("preflight requires atomic preparation", async () => {
    const f = await preflightFixture();
    f.record.atomicPreparation = false;

    await assert.rejects(
        f.run(), /Atomically prepared/
    );
});

test("preflight rejects missing reservation", async () => {
    const f = await preflightFixture();
    f.rows.pop();

    await assert.rejects(
        f.run(), /reservations do not match/
    );
});

test("preflight rejects spent Treasury funding", async () => {
    const f = await preflightFixture();
    f.spendFunding();

    await assert.rejects(
        f.run(), /Treasury input no longer available/
    );
});

test("preflight rejects spent collateral", async () => {
    const f = await preflightFixture();
    f.spendCollateral();

    await assert.rejects(
        f.run(), /Treasury input no longer available/
    );
});

test("preflight rejects changed Evidence state", async () => {
    const f = await preflightFixture();
    f.changeEvidence();

    await assert.rejects(
        f.run(), /Evidence state changed/
    );
});

test("preflight rejects changed Registry state", async () => {
    const f = await preflightFixture();
    f.changeRegistry();

    await assert.rejects(
        f.run(), /Registry state changed/
    );
});

test("preflight rejects revoked previous signer", async () => {
    const f = await preflightFixture();
    f.revoke("officer");

    await assert.rejects(
        f.run(), /Signer authorization revoked/
    );
});

test("preflight rejects cancelled application operation", async () => {
    const f = await preflightFixture();
    f.cancelOperation();

    await assert.rejects(
        f.run(), /no longer authorized/
    );
});

test("preflight rejects expired transaction", async () => {
    const f = await preflightFixture();
    f.setSlot(151);

    await assert.rejects(
        f.run(), /Transaction expired/
    );
});

test("preflight rejects insufficient remaining validity", async () => {
    const f = await preflightFixture();
    f.setSlot(140);

    await assert.rejects(
        f.run(), /Insufficient remaining validity/
    );
});

test("preflight rejects transaction before validity start", () => {
    assert.throws(
        () => verifyValidityInterval(
            preflightTransaction(),
            80
        ),
        /validity has not started/
    );
});

test("preflight rejects transaction without expiration", () => {
    assert.throws(
        () => verifyValidityInterval(
            preflightTransaction({ expiry: false }),
            100
        ),
        /no expiration slot/
    );
});
