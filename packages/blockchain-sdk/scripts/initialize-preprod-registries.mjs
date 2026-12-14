import assert from "node:assert/strict";

import {
    buildInitializeSupervisorRegistryTx,
    deserializeSupervisorRegistryDatum,
    isSameOutputReference,
    getUtxoReference,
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

const wallets = await createTestWallets();

const {
    deployment,
    policeEvidenceSeed,
} = await createTestDeployment(wallets);

// Initialize a single institution Registry

async function initializeRegistry(
    institutionId,
    administrator,
    treasury,
    supervisor
) {
    const institution = deployment.institutions.find(
        item => item.id === institutionId
    );

    const registry = institution.registry;

    console.log(
        "\nInitializing Registry:",
        institutionId
    );

    console.log(
        "Registry policy ID:",
        registry.policyId
    );

    // Prevent accidental repeated initialization.
    const existing =
        await provider.fetchAddressUTxOs(
            registry.address,
            registry.registryAssetUnit
        );

    if (existing.length > 0) {
        console.log("Registry already exists");

        const state = await fetchStateUtxo(
            registry.address,
            registry.registryAssetUnit
        );

        const datum =
            deserializeSupervisorRegistryDatum(
                state.output.plutusData
            );

        assert.equal(
            datum.supervisor,
            supervisor.keyHash
        );

        assert.equal(datum.version, 0n);

        return;
    }

    const funding = await getTreasuryFunding(
        treasury
    );

    // Preserve the Police Evidence seed for registration.
    if (institutionId === "police-a") {
        funding.fundingUtxos =
            funding.fundingUtxos.filter(
                utxo => !isSameOutputReference(
                    getUtxoReference(utxo),
                    policeEvidenceSeed
                )
            );
    }

    // Construct the unsigned Registry transaction.
    const result =
        await buildInitializeSupervisorRegistryTx(
            createBuilder(),
            {
                institution,
                funding,
                initialSupervisor: supervisor.keyHash,
                lockedLovelace: 3000000n,
            }
        );

    console.log(
        "Required signers:",
        result.requiredSigners
    );

    // Administrator and Treasury signatures.
    const txId = await signAndSubmit(
        result.unsignedTx,
        [administrator, treasury]
    );

    await waitForConfirmation(txId);

    // Retrieve and verify the newly created state.
    const registryUtxo = await fetchStateUtxo(
        result.registryAddress,
        result.registryAssetUnit
    );

    const datum =
        deserializeSupervisorRegistryDatum(
            registryUtxo.output.plutusData
        );

    assert.equal(
        datum.supervisor,
        supervisor.keyHash
    );

    assert.equal(datum.version, 0n);

    console.log(
        "Verified Registry supervisor:",
        datum.supervisor
    );

    console.log(
        "Verified Registry version:",
        datum.version.toString()
    );

    console.log(
        "Registry UTxO:",
        registryUtxo.input
    );

    console.log(
        "Registry initialization successful:",
        institutionId
    );
}

// Execute Registry initialization transactions

await initializeRegistry(
    "police-a",
    wallets.policeAdministrator,
    wallets.policeTreasury,
    wallets.policeSupervisor
);

await initializeRegistry(
    "gad",
    wallets.gadAdministrator,
    wallets.gadTreasury,
    wallets.gadSupervisor
);

console.log("\nBoth Supervisor Registries verified");

console.log(
    "Shared Evidence Policy ID:",
    deployment.evidence.policyId
);

console.log(
    "Shared Evidence Address:",
    deployment.evidence.address
);