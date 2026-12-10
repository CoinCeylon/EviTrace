import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import {
    createTransactionBuilder,
    buildInitiateEvidenceTransferTx,
    buildUpdateSupervisorTx,
    createEvidenceAssetId,
    toAssetUnit,
    deserializeEvidenceDatum,
    deserializeSupervisorRegistryDatum,
    mergeTransactionWitnesses,
} from "../dist/index.js";

import {
    createTestWallets,
    getTreasuryFunding,
    fetchStateUtxo,
} from "./preprod-test-environment.mjs";

import {
    createTestDeployment,
} from "./preprod-test-deployment.mjs";

// Load the existing Preprod deployment

const projectId = process.env.BLOCKFROST_PROJECT_ID;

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

const assetId = createEvidenceAssetId(
    deployment.evidence.policyId,
    policeEvidenceSeed
);

const assetUnit = toAssetUnit(assetId);

const evidenceUtxo = await fetchStateUtxo(
    deployment.evidence.address,
    assetUnit
);

const evidenceDatum = deserializeEvidenceDatum(
    evidenceUtxo.output.plutusData
);

assert.equal(evidenceDatum.version, 4n);

assert.equal(
    evidenceDatum.custodian,
    wallets.gadTreasury.keyHash
);

const gadRegistry = await fetchStateUtxo(
    gad.registry.address,
    gad.registry.registryAssetUnit
);

const policeRegistry = await fetchStateUtxo(
    police.registry.address,
    police.registry.registryAssetUnit
);

const policeDatum =
    deserializeSupervisorRegistryDatum(
        policeRegistry.output.plutusData
    );

assert.equal(policeDatum.version, 1n);

assert.equal(
    policeDatum.supervisor,
    wallets.policeReplacementSupervisor.keyHash
);

const eventCommitment = createHash("sha256")
    .update("evitrace-final-integration-verification")
    .digest("hex");

// Test 1 and 2: Permanent SDK evaluator strategies

const results = [];

for (const evaluator of ["scalus", "blockfrost"]) {

    console.log("\nTesting evaluator:", evaluator);

    try {

        const builder = createTransactionBuilder(
            projectId,
            { evaluator }
        );

        const result =
            await buildInitiateEvidenceTransferTx(
                builder,
                {
                    deployment,
                    institutionId: "gad",

                    funding: await getTreasuryFunding(
                        wallets.gadTreasury
                    ),

                    registryUtxo: gadRegistry,
                    evidenceUtxo,
                    assetId,

                    officer: wallets.gadOfficer.keyHash,

                    recipientInstitutionId: "police-a",

                    eventCommitment,
                }
            );

        assert.ok(result.unsignedTx);

        assert.equal(result.datum.version, 5n);

        assert.equal(
            result.datum.pendingRecipient,
            wallets.policeTreasury.keyHash
        );

        assert.equal(
            result.datum.reportCommitment,
            evidenceDatum.reportCommitment
        );

        results.push({
            test: `${evaluator} evaluator`,
            status: "PASS",
        });

        console.log("Transaction evaluation passed");

    } catch (error) {

        results.push({
            test: `${evaluator} evaluator`,
            status: "FAIL",
        });

        console.error(
            String(error?.message ?? error)
                .split("For txHex:")[0]
        );
    }
}

// Test 3: Reject unauthorized supervisor approval

console.log("\nTesting unauthorized Registry approval");

const updateResult = await buildUpdateSupervisorTx(
    createTransactionBuilder(
        projectId,
        { evaluator: "scalus" }
    ),
    {
        institution: police,

        funding: await getTreasuryFunding(
            wallets.policeTreasury
        ),

        registryUtxo: policeRegistry,

        newSupervisor: wallets.policeSupervisor.keyHash,
    }
);

// Collect an unauthorized signature instead of
// the required Administrator signature.

const treasuryWitness =
    await wallets.policeTreasury.wallet.signTx(
        updateResult.unsignedTx,
        true,
        false
    );

const unauthorizedWitness =
    await wallets.policeSupervisor.wallet.signTx(
        updateResult.unsignedTx,
        true,
        false
    );

const signatures = await mergeTransactionWitnesses(
    updateResult.unsignedTx,
    [
        treasuryWitness,
        unauthorizedWitness,
    ]
);

assert.equal(signatures.isComplete, false);

assert.ok(
    signatures.missingSigners.includes(
        wallets.policeAdministrator.keyHash
    )
);

results.push({
    test: "Unauthorized Registry approval",
    status: "PASS",
});

// Final summary

console.log("\nIntegration verification results:");

console.table(results);

assert.ok(
    results.every(result => result.status === "PASS"),
    "One or more integration checks failed"
);

console.log("\nALL INTEGRATION CHECKS PASSED");

console.log(
    "No transactions were submitted"
);