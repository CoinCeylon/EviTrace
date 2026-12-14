import test from "node:test";
import assert from "node:assert/strict";

import {
    pubKeyAddress,
    serializeAddressObj,
} from "@meshsdk/core";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    buildRegisterEvidenceTx,
    serializeSupervisorRegistryDatum,
    encodePlutusData,
    deriveAssetName,
    buildInitiateEvidenceTransferTx,
    serializeEvidenceDatum,
    createEvidenceAssetId,
    toAssetUnit,
    buildAcceptEvidenceTransferTx,
    deserializeEvidenceDatum,
    buildAssignExaminerTx,
    buildRecordReportTx,
} from "../dist/index.js";

const ADMINISTRATOR = "11".repeat(28);
const TREASURY = "22".repeat(28);
const SUPERVISOR = "33".repeat(28);
const OFFICER = "44".repeat(28);

function createUtxo(txHash, address, amount) {
    return {
        input: {
            txHash,
            outputIndex: 0,
        },
        output: {
            address,
            amount,
        },
    };
}

function createRegistrationInput(
    kind = InstitutionKind.Police
) {
    const deployment = createCardanoDeploymentConfig({
        network: "preprod",
        institutions: [
            {
                id: "police-a",
                kind,
                administrator: ADMINISTRATOR,
                treasury: TREASURY,
                seed: {
                    transactionId: "55".repeat(32),
                    outputIndex: 0,
                },
            },
        ],
    });

    const registry =
        deployment.institutions[0].registry;

    const treasuryAddress = serializeAddressObj(
        pubKeyAddress(TREASURY),
        0
    );

    const seedUtxo = createUtxo(
        "66".repeat(32),
        treasuryAddress,
        [
            {
                unit: "lovelace",
                quantity: "30000000",
            },
        ]
    );

    const collateral = createUtxo(
        "77".repeat(32),
        treasuryAddress,
        [
            {
                unit: "lovelace",
                quantity: "5000000",
            },
        ]
    );

    const registryUtxo = createUtxo(
        "88".repeat(32),
        registry.address,
        [
            {
                unit: "lovelace",
                quantity: "3000000",
            },
            {
                unit: registry.registryAssetUnit,
                quantity: "1",
            },
        ]
    );

    registryUtxo.output.plutusData =
        encodePlutusData(
            serializeSupervisorRegistryDatum({
                supervisor: SUPERVISOR,
                version: 0n,
            })
        );

    return {
        deployment,
        institutionId: "police-a",

        funding: {
            treasury: TREASURY,
            changeAddress: treasuryAddress,
            fundingUtxos: [seedUtxo],
            collateral,
        },

        registryUtxo,

        seed: {
            transactionId: seedUtxo.input.txHash,
            outputIndex: 0,
        },

        officer: OFFICER,
        caseLinkCommitment: "aa".repeat(32),
        evidenceCommitment: "bb".repeat(32),
        eventCommitment: "cc".repeat(32),
        lockedLovelace: 4000000n,
    };
}

function createMockBuilder() {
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
        "txInRedeemerValue",
    ];

    for (const method of methods) {
        builder[method] = (...args) => {
            calls.push({ method, args });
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

    return { builder, calls };
}

// Evidence registration tests
test("Build Evidence registration instructions", async () => {
    const input = createRegistrationInput();
    const { builder, calls } = createMockBuilder();

    const result = await buildRegisterEvidenceTx(
        builder,
        input
    );

    assert.equal(result.unsignedTx, "deadbeef");

    assert.equal(
        result.assetId.assetName,
        deriveAssetName(input.seed)
    );

    assert.equal(
        result.assetId.policyId,
        input.deployment.evidence.policyId
    );

    assert.deepEqual(result.requiredSigners, [
        OFFICER,
        SUPERVISOR,
        TREASURY,
    ]);

    assert.equal(result.datum.custodian, TREASURY);
    assert.equal(result.datum.version, 0n);
    assert.equal(result.datum.assignedExaminer, null);
    assert.equal(result.datum.pendingRecipient, null);
    assert.equal(result.datum.reportCommitment, null);

    const reference = calls.find(
        call => call.method === "readOnlyTxInReference"
    );

    assert.deepEqual(reference.args, [
        input.registryUtxo.input.txHash,
        0,
    ]);

    const mint = calls.find(
        call => call.method === "mint"
    );

    assert.deepEqual(mint.args, [
        "1",
        result.assetId.policyId,
        result.assetId.assetName,
    ]);

    const output = calls.find(
        call => call.method === "txOut"
    );

    assert.deepEqual(output.args, [
        result.evidenceAddress,
        [
            {
                unit: "lovelace",
                quantity: "4000000",
            },
            {
                unit: result.assetUnit,
                quantity: "1",
            },
        ],
    ]);
});

test("Reject evidence registration by GAD", async () => {
    const input = createRegistrationInput(
        InstitutionKind.GovernmentAnalyst
    );

    const { builder } = createMockBuilder();

    await assert.rejects(
        () => buildRegisterEvidenceTx(builder, input),
        /Only Police institutions can register evidence/
    );
});

test("Reject officer equal to supervisor", async () => {
    const input = createRegistrationInput();
    const { builder } = createMockBuilder();

    input.officer = SUPERVISOR;

    await assert.rejects(
        () => buildRegisterEvidenceTx(builder, input),
        /Actor, supervisor and treasury must be distinct/
    );
});

test("Reject missing evidence seed", async () => {
    const input = createRegistrationInput();
    const { builder } = createMockBuilder();

    input.seed.transactionId = "99".repeat(32);

    await assert.rejects(
        () => buildRegisterEvidenceTx(builder, input),
        /Evidence seed UTxO is missing from treasury funding/
    );
});

test("Reject invalid evidence commitment", async () => {
    const input = createRegistrationInput();
    const { builder } = createMockBuilder();

    input.evidenceCommitment = "abcd";

    await assert.rejects(
        () => buildRegisterEvidenceTx(builder, input),
        /hexadecimal/
    );
});

// Evidence transfer test fixtures
const GAD_TREASURY = "12".repeat(28);

function createTransferInput() {
    const registration = createRegistrationInput();

    const deployment = createCardanoDeploymentConfig({
        network: "preprod",
        institutions: [
            {
                id: "police-a",
                kind: InstitutionKind.Police,
                administrator: ADMINISTRATOR,
                treasury: TREASURY,
                seed: {
                    transactionId: "55".repeat(32),
                    outputIndex: 0,
                },
            },
            {
                id: "gad",
                kind: InstitutionKind.GovernmentAnalyst,
                administrator: "13".repeat(28),
                treasury: GAD_TREASURY,
                seed: {
                    transactionId: "14".repeat(32),
                    outputIndex: 0,
                },
            },
        ],
    });

    const assetId = createEvidenceAssetId(
        deployment.evidence.policyId,
        registration.seed
    );

    const assetUnit = toAssetUnit(assetId);

    const currentDatum = {
        assetName: assetId.assetName,
        caseLinkCommitment: "aa".repeat(32),
        evidenceCommitment: "bb".repeat(32),
        custodian: TREASURY,
        assignedExaminer: null,
        pendingRecipient: null,
        reportCommitment: null,
        eventCommitment: "cc".repeat(32),
        version: 0n,
    };

    const evidenceUtxo = createUtxo(
        "15".repeat(32),
        deployment.evidence.address,
        [
            {
                unit: "lovelace",
                quantity: "4000000",
            },
            {
                unit: assetUnit,
                quantity: "1",
            },
        ]
    );

    evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum(currentDatum)
        );

    // Use a separate funding UTxO for spending.
    registration.funding.fundingUtxos[0].input.txHash =
        "16".repeat(32);

    return {
        deployment,
        institutionId: "police-a",
        funding: registration.funding,
        registryUtxo: registration.registryUtxo,
        evidenceUtxo,
        assetId,
        officer: OFFICER,
        recipientInstitutionId: "gad",
        eventCommitment: "dd".repeat(32),
    };
}

// Initiate Evidence Transfer tests
test("Build Evidence transfer initiation", async () => {
    const input = createTransferInput();
    const { builder, calls } = createMockBuilder();

    const result =
        await buildInitiateEvidenceTransferTx(
            builder,
            input
        );

    assert.equal(result.unsignedTx, "deadbeef");

    assert.deepEqual(result.datum, {
        ...result.previousDatum,
        pendingRecipient: GAD_TREASURY,
        eventCommitment: "dd".repeat(32),
        version: 1n,
    });

    assert.equal(result.datum.custodian, TREASURY);

    assert.deepEqual(result.requiredSigners, [
        OFFICER,
        SUPERVISOR,
        TREASURY,
    ]);

    const inputs = calls.filter(
        call => call.method === "txIn"
    );

    assert.equal(inputs.length, 2);

    assert.equal(
        inputs[0].args[0],
        input.evidenceUtxo.input.txHash
    );

    assert.equal(
        calls.some(call => call.method === "mint"),
        false
    );

    const reference = calls.find(
        call => call.method === "readOnlyTxInReference"
    );

    assert.deepEqual(reference.args, [
        input.registryUtxo.input.txHash,
        0,
    ]);

    const output = calls.find(
        call => call.method === "txOut"
    );

    assert.deepEqual(output.args, [
        input.deployment.evidence.address,
        [
            {
                unit: "lovelace",
                quantity: "4000000",
            },
            {
                unit: toAssetUnit(input.assetId),
                quantity: "1",
            },
        ],
    ]);
});

test("Reject transfer to current custodian", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.recipientInstitutionId = "police-a";

    await assert.rejects(
        () => buildInitiateEvidenceTransferTx(
            builder,
            input
        ),
        /Transfer recipient must differ from current custodian/
    );
});

test("Reject transfer with unchanged event commitment", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.eventCommitment = "cc".repeat(32);

    await assert.rejects(
        () => buildInitiateEvidenceTransferTx(
            builder,
            input
        ),
        /New event commitment must differ/
    );
});

test("Reject decreasing Evidence locked ADA", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.lockedLovelace = 3000000n;

    await assert.rejects(
        () => buildInitiateEvidenceTransferTx(
            builder,
            input
        ),
        /Evidence locked lovelace cannot decrease/
    );
});

test("Reject transfer when another transfer is pending", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                assetName: input.assetId.assetName,
                caseLinkCommitment: "aa".repeat(32),
                evidenceCommitment: "bb".repeat(32),
                custodian: TREASURY,
                assignedExaminer: null,
                pendingRecipient: GAD_TREASURY,
                reportCommitment: null,
                eventCommitment: "cc".repeat(32),
                version: 0n,
            })
        );

    await assert.rejects(
        () => buildInitiateEvidenceTransferTx(
            builder,
            input
        ),
        /Evidence already has a pending transfer/
    );
});

// Accept Evidence Transfer test fixtures
const GAD_SUPERVISOR = "17".repeat(28);
const GAD_OFFICER = "18".repeat(28);

function createAcceptTransferInput() {
    const transfer = createTransferInput();

    const gad = transfer.deployment.institutions.find(
        item => item.id === "gad"
    );

    const treasuryAddress = serializeAddressObj(
        pubKeyAddress(GAD_TREASURY),
        0
    );

    const currentDatum = deserializeEvidenceDatum(
        transfer.evidenceUtxo.output.plutusData
    );

    // Simulate a previously initiated transfer.
    transfer.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...currentDatum,
                pendingRecipient: GAD_TREASURY,
                eventCommitment: "dd".repeat(32),
                version: 1n,
            })
        );

    const registryUtxo = createUtxo(
        "19".repeat(32),
        gad.registry.address,
        [
            {
                unit: "lovelace",
                quantity: "3000000",
            },
            {
                unit: gad.registry.registryAssetUnit,
                quantity: "1",
            },
        ]
    );

    registryUtxo.output.plutusData =
        encodePlutusData(
            serializeSupervisorRegistryDatum({
                supervisor: GAD_SUPERVISOR,
                version: 0n,
            })
        );

    return {
        deployment: transfer.deployment,
        institutionId: "gad",

        funding: {
            treasury: GAD_TREASURY,
            changeAddress: treasuryAddress,

            fundingUtxos: [
                createUtxo(
                    "20".repeat(32),
                    treasuryAddress,
                    [
                        {
                            unit: "lovelace",
                            quantity: "30000000",
                        },
                    ]
                ),
            ],

            collateral: createUtxo(
                "21".repeat(32),
                treasuryAddress,
                [
                    {
                        unit: "lovelace",
                        quantity: "5000000",
                    },
                ]
            ),
        },

        registryUtxo,

        evidenceUtxo: transfer.evidenceUtxo,
        assetId: transfer.assetId,

        officer: GAD_OFFICER,
        eventCommitment: "ee".repeat(32),
    };
}

// Accept Evidence Transfer tests
test("Build Evidence transfer acceptance", async () => {
    const input = createAcceptTransferInput();
    const { builder, calls } = createMockBuilder();

    const result = await buildAcceptEvidenceTransferTx(
        builder,
        input
    );

    assert.equal(result.unsignedTx, "deadbeef");

    assert.deepEqual(result.datum, {
        ...result.previousDatum,
        custodian: GAD_TREASURY,
        pendingRecipient: null,
        assignedExaminer: null,
        eventCommitment: "ee".repeat(32),
        version: 2n,
    });

    assert.deepEqual(result.requiredSigners, [
        GAD_OFFICER,
        GAD_SUPERVISOR,
        GAD_TREASURY,
    ]);

    const reference = calls.find(
        call => call.method === "readOnlyTxInReference"
    );

    assert.deepEqual(reference.args, [
        input.registryUtxo.input.txHash,
        0,
    ]);

    assert.equal(
        calls.some(call => call.method === "mint"),
        false
    );
});

test("Reject acceptance without pending transfer", async () => {
    const input = createAcceptTransferInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                pendingRecipient: null,
            })
        );

    await assert.rejects(
        () => buildAcceptEvidenceTransferTx(
            builder,
            input
        ),
        /Evidence has no pending transfer/
    );
});

test("Reject acceptance by an unintended institution", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                pendingRecipient: GAD_TREASURY,
                version: 1n,
            })
        );

    // Police A attempts to accept a transfer intended for GAD.
    await assert.rejects(
        () => buildAcceptEvidenceTransferTx(
            builder,
            input
        ),
        /Only the pending recipient can accept the transfer/
    );
});

// ============================================================
// Assign Examiner test fixtures
// ============================================================

const EXAMINER = "23".repeat(28);

function createAssignExaminerInput() {
    const input = createAcceptTransferInput();

    const currentDatum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    // Simulate completed acceptance by GAD.
    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...currentDatum,
                custodian: GAD_TREASURY,
                pendingRecipient: null,
                assignedExaminer: null,
                eventCommitment: "ee".repeat(32),
                version: 2n,
            })
        );

    return {
        ...input,
        examiner: EXAMINER,
        eventCommitment: "ff".repeat(32),
    };
}

// Assign Examiner tests
test("Build Examiner assignment instructions", async () => {
    const input = createAssignExaminerInput();
    const { builder, calls } = createMockBuilder();

    const result = await buildAssignExaminerTx(
        builder,
        input
    );

    assert.equal(result.unsignedTx, "deadbeef");

    assert.deepEqual(result.datum, {
        ...result.previousDatum,
        assignedExaminer: EXAMINER,
        eventCommitment: "ff".repeat(32),
        version: 3n,
    });

    assert.deepEqual(result.requiredSigners, [
        GAD_OFFICER,
        GAD_SUPERVISOR,
        GAD_TREASURY,
    ]);

    assert.equal(
        calls.some(call => call.method === "mint"),
        false
    );

    const reference = calls.find(
        call => call.method === "readOnlyTxInReference"
    );

    assert.deepEqual(reference.args, [
        input.registryUtxo.input.txHash,
        0,
    ]);
});

test("Reject Examiner assignment by Police", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.examiner = EXAMINER;

    await assert.rejects(
        () => buildAssignExaminerTx(builder, input),
        /Only GAD institutions can assign examiners/
    );
});

test("Reject Examiner equal to GAD Supervisor", async () => {
    const input = createAssignExaminerInput();
    const { builder } = createMockBuilder();

    input.examiner = GAD_SUPERVISOR;

    await assert.rejects(
        () => buildAssignExaminerTx(builder, input),
        /Examiner must differ from officer, supervisor and treasury/
    );
});

test("Reject Examiner assignment after report", async () => {
    const input = createAssignExaminerInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                assignedExaminer: EXAMINER,
                reportCommitment: "ab".repeat(32),
            })
        );

    input.examiner = "24".repeat(28);

    await assert.rejects(
        () => buildAssignExaminerTx(builder, input),
        /Cannot assign examiner after a report is recorded/
    );
});

test("Reject Examiner assignment during pending transfer", async () => {
    const input = createAssignExaminerInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                pendingRecipient: TREASURY,
            })
        );

    await assert.rejects(
        () => buildAssignExaminerTx(builder, input),
        /Cannot assign examiner during a pending transfer/
    );
});

// Record Examination Report test fixtures

const REPORT_COMMITMENT = "ab".repeat(32);

function createRecordReportInput() {
    const input = createAssignExaminerInput();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    // Simulate a completed examiner assignment.
    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                assignedExaminer: EXAMINER,
                eventCommitment: "ff".repeat(32),
                version: 3n,
            })
        );

    return {
        ...input,
        examiner: EXAMINER,
        reportCommitment: REPORT_COMMITMENT,
        eventCommitment: "ac".repeat(32),
    };
}

// Record Examination Report tests

test("Build Examination Report instructions", async () => {
    const input = createRecordReportInput();
    const { builder, calls } = createMockBuilder();

    const result = await buildRecordReportTx(
        builder,
        input
    );

    assert.equal(result.unsignedTx, "deadbeef");

    assert.deepEqual(result.datum, {
        ...result.previousDatum,
        reportCommitment: REPORT_COMMITMENT,
        eventCommitment: "ac".repeat(32),
        version: 4n,
    });

    assert.deepEqual(result.requiredSigners, [
        EXAMINER,
        GAD_SUPERVISOR,
        GAD_TREASURY,
    ]);

    assert.equal(
        calls.some(call => call.method === "mint"),
        false
    );

    const signers = calls
        .filter(
            call => call.method === "requiredSignerHash"
        )
        .map(call => call.args[0]);

    assert.deepEqual(signers, [
        EXAMINER,
        GAD_SUPERVISOR,
        GAD_TREASURY,
    ]);
});

test("Reject report from an unassigned examiner", async () => {
    const input = createRecordReportInput();
    const { builder } = createMockBuilder();

    input.examiner = "24".repeat(28);

    await assert.rejects(
        () => buildRecordReportTx(builder, input),
        /Only the assigned examiner can record the report/
    );
});

test("Reject overwriting an existing report", async () => {
    const input = createRecordReportInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                reportCommitment: "ad".repeat(32),
            })
        );

    await assert.rejects(
        () => buildRecordReportTx(builder, input),
        /Examination report is already recorded/
    );
});

test("Reject report during pending transfer", async () => {
    const input = createRecordReportInput();
    const { builder } = createMockBuilder();

    const datum = deserializeEvidenceDatum(
        input.evidenceUtxo.output.plutusData
    );

    input.evidenceUtxo.output.plutusData =
        encodePlutusData(
            serializeEvidenceDatum({
                ...datum,
                pendingRecipient: TREASURY,
            })
        );

    await assert.rejects(
        () => buildRecordReportTx(builder, input),
        /Cannot record report during a pending transfer/
    );
});

test("Reject invalid report commitment", async () => {
    const input = createRecordReportInput();
    const { builder } = createMockBuilder();

    input.reportCommitment = "abcd";

    await assert.rejects(
        () => buildRecordReportTx(builder, input),
        /hexadecimal/
    );
});

test("Reject report recording by Police", async () => {
    const input = createTransferInput();
    const { builder } = createMockBuilder();

    input.examiner = EXAMINER;
    input.reportCommitment = REPORT_COMMITMENT;

    await assert.rejects(
        () => buildRecordReportTx(builder, input),
        /Only GAD institutions can record examination reports/
    );
});