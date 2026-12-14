import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import {
    buildUpdateSupervisorTx,
    buildRegisterEvidenceTx,
    buildInitiateEvidenceTransferTx,
    buildAcceptEvidenceTransferTx,
    buildAssignExaminerTx,
    buildRecordReportTx,
    deserializeSupervisorRegistryDatum,
    deserializeEvidenceDatum,
    createEvidenceAssetId,
    toAssetUnit,
    getUtxoReference,
    isSameOutputReference,
} from "../dist/index.js";

import {
    createTestWallets,
    createBuilder,
    getTreasuryFunding,
    signAndSubmit,
    waitForConfirmation,
    fetchStateUtxo,
    provider,
} from "./preprod-test-environment.mjs";

import {
    createTestDeployment,
} from "./preprod-test-deployment.mjs";

// Test environment

const wallets = await createTestWallets();

const {
    deployment,
    policeEvidenceSeed,
} = await createTestDeployment(wallets);

const police = deployment.institutions.find(
    item => item.id === "police-a"
);

const gad = deployment.institutions.find(
    item => item.id === "gad"
);

assert.ok(police);
assert.ok(gad);

// Generate synthetic commitments for testing only.
function commitment(label) {
    return createHash("sha256")
        .update(`evitrace-preprod-e2e:${label}`)
        .digest("hex");
}

const assetId = createEvidenceAssetId(
    deployment.evidence.policyId,
    policeEvidenceSeed
);

const assetUnit = toAssetUnit(assetId);

const evidenceAddress = deployment.evidence.address;

const completedTransactions = [];

// Reusable transaction execution

async function executeTransaction(
    name,
    result,
    signers
) {
    console.log("\nExecuting:", name);

    console.log(
        "Required signers:",
        result.requiredSigners
    );

    const txId = await signAndSubmit(
        result.unsignedTx,
        signers
    );

    await waitForConfirmation(txId);

    completedTransactions.push({
        name,
        txId,
    });

    return txId;
}

// Retrieve current Registry state.
async function getRegistry(institution) {
    return fetchStateUtxo(
        institution.registry.address,
        institution.registry.registryAssetUnit
    );
}

// Retrieve and decode the Evidence state.
async function getEvidence(expectedTxId) {

    const utxo = await fetchStateUtxo(
        evidenceAddress,
        assetUnit,
        120000,
        expectedTxId
    );

    const datum = deserializeEvidenceDatum(
        utxo.output.plutusData
    );

    return { utxo, datum };
}

// Preserve the Evidence seed during supervisor replacement.
async function getPoliceFunding(preserveSeed = false) {

    const funding = await getTreasuryFunding(
        wallets.policeTreasury
    );

    if (preserveSeed) {
        funding.fundingUtxos =
            funding.fundingUtxos.filter(
                utxo => !isSameOutputReference(
                    getUtxoReference(utxo),
                    policeEvidenceSeed
                )
            );
    }

    return funding;
}

async function getGadFunding() {
    return getTreasuryFunding(
        wallets.gadTreasury
    );
}

// Step 1: Replace Police Supervisor

console.log("\nSTEP 1: Replace Police Supervisor");

let policeRegistry = await getRegistry(police);

let policeDatum = deserializeSupervisorRegistryDatum(
    policeRegistry.output.plutusData
);

const replacementSupervisor =
    wallets.policeReplacementSupervisor.keyHash;

if (
    policeDatum.supervisor ===
        wallets.policeSupervisor.keyHash &&
    policeDatum.version === 0n
) {

    const result = await buildUpdateSupervisorTx(
        createBuilder(),
        {
            institution: police,
            funding: await getPoliceFunding(true),
            registryUtxo: policeRegistry,
            newSupervisor: replacementSupervisor,
        }
    );

    const txId = await executeTransaction(
        "Replace Police Supervisor",
        result,
        [
            wallets.policeAdministrator,
            wallets.policeTreasury,
        ]
    );

    policeRegistry = await fetchStateUtxo(
        police.registry.address,
        police.registry.registryAssetUnit,
        120000,
        txId
    );

    policeDatum = deserializeSupervisorRegistryDatum(
        policeRegistry.output.plutusData
    );
}

assert.equal(
    policeDatum.supervisor,
    replacementSupervisor
);

assert.equal(policeDatum.version, 1n);

console.log("Police Supervisor verified");
console.log("Registry version:", policeDatum.version);

// Step 2: Register Evidence

console.log("\nSTEP 2: Register Evidence");

const existingEvidence =
    await provider.fetchAddressUTxOs(
        evidenceAddress,
        assetUnit
    );

assert.ok(
    existingEvidence.length <= 1,
    "Unexpected duplicate Evidence state"
);

if (existingEvidence.length === 0) {

    const result = await buildRegisterEvidenceTx(
        createBuilder(),
        {
            deployment,
            institutionId: "police-a",
            funding: await getPoliceFunding(),
            registryUtxo: policeRegistry,
            seed: policeEvidenceSeed,
            officer: wallets.policeOfficer.keyHash,

            caseLinkCommitment:
                commitment("case-link"),

            evidenceCommitment:
                commitment("evidence"),

            eventCommitment:
                commitment("register"),

            lockedLovelace: 3000000n,
        }
    );

    const txId = await executeTransaction(
        "Register Evidence",
        result,
        [
            wallets.policeOfficer,
            wallets.policeReplacementSupervisor,
            wallets.policeTreasury,
        ]
    );

    const { datum } = await getEvidence(txId);

    assert.equal(datum.version, 0n);

    assert.equal(
        datum.custodian,
        wallets.policeTreasury.keyHash
    );
}

let state = await getEvidence();

console.log("Evidence asset unit:", assetUnit);
console.log("Evidence version:", state.datum.version);

// Step 3: Initiate Evidence Transfer

console.log("\nSTEP 3: Initiate Evidence Transfer");

if (state.datum.version === 0n) {

    const result =
        await buildInitiateEvidenceTransferTx(
            createBuilder(),
            {
                deployment,
                institutionId: "police-a",
                funding: await getPoliceFunding(),
                registryUtxo: policeRegistry,
                evidenceUtxo: state.utxo,
                assetId,

                officer: wallets.policeOfficer.keyHash,

                recipientInstitutionId: "gad",

                eventCommitment:
                    commitment("initiate-transfer"),
            }
        );

    const txId = await executeTransaction(
        "Initiate Evidence Transfer",
        result,
        [
            wallets.policeOfficer,
            wallets.policeReplacementSupervisor,
            wallets.policeTreasury,
        ]
    );

    state = await getEvidence(txId);

    assert.equal(state.datum.version, 1n);

    assert.equal(
        state.datum.custodian,
        wallets.policeTreasury.keyHash
    );

    assert.equal(
        state.datum.pendingRecipient,
        wallets.gadTreasury.keyHash
    );
}

console.log("Evidence version:", state.datum.version);

// Step 4: Accept Evidence Transfer

console.log("\nSTEP 4: Accept Evidence Transfer");

const gadRegistry = await getRegistry(gad);

const gadDatum = deserializeSupervisorRegistryDatum(
    gadRegistry.output.plutusData
);

assert.equal(
    gadDatum.supervisor,
    wallets.gadSupervisor.keyHash
);

if (state.datum.version === 1n) {

    const result =
        await buildAcceptEvidenceTransferTx(
            createBuilder(),
            {
                deployment,
                institutionId: "gad",
                funding: await getGadFunding(),
                registryUtxo: gadRegistry,
                evidenceUtxo: state.utxo,
                assetId,

                officer: wallets.gadOfficer.keyHash,

                eventCommitment:
                    commitment("accept-transfer"),
            }
        );

    const txId = await executeTransaction(
        "Accept Evidence Transfer",
        result,
        [
            wallets.gadOfficer,
            wallets.gadSupervisor,
            wallets.gadTreasury,
        ]
    );

    state = await getEvidence(txId);

    assert.equal(state.datum.version, 2n);

    assert.equal(
        state.datum.custodian,
        wallets.gadTreasury.keyHash
    );

    assert.equal(
        state.datum.pendingRecipient,
        null
    );
}

console.log("Evidence version:", state.datum.version);

// Step 5: Assign Examiner

console.log("\nSTEP 5: Assign Examiner");

if (state.datum.version === 2n) {

    const result = await buildAssignExaminerTx(
        createBuilder(),
        {
            deployment,
            institutionId: "gad",
            funding: await getGadFunding(),
            registryUtxo: gadRegistry,
            evidenceUtxo: state.utxo,
            assetId,

            officer: wallets.gadOfficer.keyHash,

            examiner: wallets.gadExaminer.keyHash,

            eventCommitment:
                commitment("assign-examiner"),
        }
    );

    const txId = await executeTransaction(
        "Assign Examiner",
        result,
        [
            wallets.gadOfficer,
            wallets.gadSupervisor,
            wallets.gadTreasury,
        ]
    );

    state = await getEvidence(txId);

    assert.equal(state.datum.version, 3n);

    assert.equal(
        state.datum.assignedExaminer,
        wallets.gadExaminer.keyHash
    );
}

console.log("Evidence version:", state.datum.version);

// Step 6: Record Examination Report

console.log("\nSTEP 6: Record Examination Report");

const reportCommitment = commitment("report");

if (state.datum.version === 3n) {

    const result = await buildRecordReportTx(
        createBuilder(),
        {
            deployment,
            institutionId: "gad",
            funding: await getGadFunding(),
            registryUtxo: gadRegistry,
            evidenceUtxo: state.utxo,
            assetId,

            examiner: wallets.gadExaminer.keyHash,

            reportCommitment,

            eventCommitment:
                commitment("record-report"),
        }
    );

    const txId = await executeTransaction(
        "Record Examination Report",
        result,
        [
            wallets.gadExaminer,
            wallets.gadSupervisor,
            wallets.gadTreasury,
        ]
    );

    state = await getEvidence(txId);

    assert.equal(state.datum.version, 4n);

    assert.equal(
        state.datum.reportCommitment,
        reportCommitment
    );
}

// Final on-chain state verification

assert.equal(state.datum.version, 4n);

assert.equal(
    state.datum.custodian,
    wallets.gadTreasury.keyHash
);

assert.equal(
    state.datum.assignedExaminer,
    wallets.gadExaminer.keyHash
);

assert.equal(
    state.datum.pendingRecipient,
    null
);

assert.equal(
    state.datum.reportCommitment,
    reportCommitment
);

assert.equal(
    state.datum.evidenceCommitment,
    commitment("evidence")
);

assert.equal(
    state.datum.caseLinkCommitment,
    commitment("case-link")
);

assert.equal(
    state.datum.eventCommitment,
    commitment("record-report")
);

console.log("\n========================================");
console.log("EVIDENCE LIFECYCLE TEST PASSED");
console.log("========================================");

console.log("\nEvidence asset:", assetUnit);

console.log("\nFinal Evidence UTxO:");
console.dir(state.utxo.input);

console.log("\nFinal Evidence datum:");
console.dir(state.datum, { depth: null });

console.log("\nTransactions completed in this run:");
console.table(completedTransactions);