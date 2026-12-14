import type { MeshTxBuilder } from "@meshsdk/core";

import type {
    InitializeSupervisorRegistryTxInput,
    InitializeSupervisorRegistryTxResult,
    SupervisorRegistryDatum,
    UpdateSupervisorTxInput,
    UpdateSupervisorTxResult,
} from "./types.js";

import {
    assertVerificationKeyHash,
} from "./validation.js";

import {
    serializeSupervisorRegistryDatum,
    serializeRegistryMintAction,
    serializeRegistrySpendAction,
} from "./serialization.js";

import {
    configureTransactionFunding,
    assertTransactionFunding,
    addRequiredSigners,
    getUtxoReference,
    isSameOutputReference,
    assertStateUtxo,
} from "./transaction-utils.js";

import {
    parameterizeSupervisorRegistry,
} from "./contracts.js";

import {
    deserializeSupervisorRegistryDatum,
} from "./deserialization.js";

// Initialize Supervisor Registry transaction
export async function buildInitializeSupervisorRegistryTx(
    builder: MeshTxBuilder,
    input: InitializeSupervisorRegistryTxInput
): Promise<InitializeSupervisorRegistryTxResult> {

    const {
        institution,
        funding,
        initialSupervisor,
        lockedLovelace,
    } = input;

    const treasury =
        institution.institution.treasury.toLowerCase();

    const administrator =
        institution.administrator.toLowerCase();

    const supervisor =
        initialSupervisor.toLowerCase();

    // Validate the initial supervisor identity.
    assertVerificationKeyHash(supervisor);

    if (
        supervisor === administrator ||
        supervisor === treasury
    ) {
        throw new Error(
            "Supervisor must differ from administrator and treasury"
        );
    }

    // Validate the requested locked ADA amount.
    if (
        typeof lockedLovelace !== "bigint" ||
        lockedLovelace <= 0n
    ) {
        throw new Error(
            "Locked lovelace must be a positive bigint"
        );
    }

    // Ensure funding belongs to the configured treasury.
    if (
        funding.treasury.toLowerCase() !== treasury
    ) {
        throw new Error(
            "Funding treasury does not match institution treasury"
        );
    }

    assertTransactionFunding(funding);

    // Verify the supplied Registry configuration.
    const registry = parameterizeSupervisorRegistry(
        {
            administrator,
            treasury,
            seed: institution.seed,
        },
        institution.registry.networkId
    );

    if (
        registry.policyId !== institution.registry.policyId ||
        registry.address !== institution.registry.address ||
        registry.registryAssetUnit !==
            institution.registry.registryAssetUnit ||
        registry.policyId !==
            institution.institution.registryPolicyId ||
        registry.registryAssetName !==
            institution.institution.registryAssetName
    ) {
        throw new Error(
            "Invalid institution Registry configuration"
        );
    }

    // Locate the mandatory Registry seed UTxO.
    const seedUtxo = funding.fundingUtxos.find(
        utxo => isSameOutputReference(
            getUtxoReference(utxo),
            institution.seed
        )
    );

    if (!seedUtxo) {
        throw new Error(
            "Registry seed UTxO is missing from treasury funding"
        );
    }

    // Exclude the explicitly consumed seed from extra inputs.
    const extraFundingUtxos =
        funding.fundingUtxos.filter(
            utxo => !isSameOutputReference(
                getUtxoReference(utxo),
                institution.seed
            )
        );

    // Create the initial Registry datum.
    const datum: SupervisorRegistryDatum = {
        supervisor,
        version: 0n,
    };

    const serializedDatum =
        serializeSupervisorRegistryDatum(datum);

    // Create the Registry minting redeemer.
    const redeemer = serializeRegistryMintAction({
        type: "InitializeRegistry",
    });

    const requiredSigners = [
        administrator,
        treasury,
    ];

    // Configure the transaction network.
    // The current EviTrace provider supports Preprod.
    if (registry.networkId !== 0) {
        throw new Error(
            "Registry initialization requires a testnet configuration"
        );
    }

    builder.setNetwork("preprod");

    // Configure treasury funding and collateral.
    configureTransactionFunding(builder, funding);

    // Explicitly consume the required seed UTxO.
    builder.txIn(
        seedUtxo.input.txHash,
        seedUtxo.input.outputIndex,
        seedUtxo.output.amount,
        seedUtxo.output.address
    );

    // Prevent the seed from being selected again.
    builder.selectUtxosFrom(extraFundingUtxos);

    // Mint exactly one Supervisor Registry NFT.
    builder
        .mintPlutusScriptV3()
        .mint(
            "1",
            registry.policyId,
            registry.registryAssetName
        )
        .mintingScript(registry.script.code)
        .mintRedeemerValue(redeemer, "Mesh");

    // Lock the Registry NFT with its initial inline datum.
    builder
        .txOut(
            registry.address,
            [
                {
                    unit: "lovelace",
                    quantity: lockedLovelace.toString(),
                },
                {
                    unit: registry.registryAssetUnit,
                    quantity: "1",
                },
            ]
        )
        .txOutInlineDatumValue(
            serializedDatum,
            "Mesh"
        );

    // Require Administrator and Treasury signatures.
    addRequiredSigners(
        builder,
        requiredSigners
    );

    // Build and evaluate the unsigned transaction.
    const unsignedTx = await builder.complete();

    return {
        unsignedTx,
        registryPolicyId: registry.policyId,
        registryAssetName: registry.registryAssetName,
        registryAssetUnit: registry.registryAssetUnit,
        registryAddress: registry.address,
        requiredSigners,
    };
}

// Update Supervisor Registry transaction
export async function buildUpdateSupervisorTx(
    builder: MeshTxBuilder,
    input: UpdateSupervisorTxInput
): Promise<UpdateSupervisorTxResult> {

    const {
        institution,
        funding,
        registryUtxo,
        newSupervisor,
    } = input;

    const treasury =
        institution.institution.treasury.toLowerCase();

    const administrator =
        institution.administrator.toLowerCase();

    const supervisor =
        newSupervisor.toLowerCase();

    assertVerificationKeyHash(supervisor);

    // Verify treasury ownership.
    if (funding.treasury.toLowerCase() !== treasury) {
        throw new Error(
            "Funding treasury does not match institution treasury"
        );
    }

    assertTransactionFunding(funding);

    // Reconstruct and verify the Registry contract.
    const registry = parameterizeSupervisorRegistry(
        {
            administrator,
            treasury,
            seed: institution.seed,
        },
        institution.registry.networkId
    );

    if (
        registry.policyId !== institution.registry.policyId ||
        registry.address !== institution.registry.address ||
        registry.registryAssetUnit !==
            institution.registry.registryAssetUnit ||
        registry.policyId !==
            institution.institution.registryPolicyId ||
        registry.registryAssetName !==
            institution.institution.registryAssetName
    ) {
        throw new Error(
            "Invalid institution Registry configuration"
        );
    }

    // Validate the current Registry state UTxO.
    const state = assertStateUtxo(
        registryUtxo,
        registry.address,
        registry.registryAssetUnit
    );

    const currentDatum =
        deserializeSupervisorRegistryDatum(
            state.inlineDatum
        );

    // Validate the current supervisor identity.
    if (
        currentDatum.supervisor === administrator ||
        currentDatum.supervisor === treasury
    ) {
        throw new Error(
            "Invalid current supervisor identity"
        );
    }

    // Prevent invalid supervisor assignments.
    if (
        supervisor === administrator ||
        supervisor === treasury
    ) {
        throw new Error(
            "Supervisor must differ from administrator and treasury"
        );
    }

    if (supervisor === currentDatum.supervisor) {
        throw new Error(
            "New supervisor must differ from current supervisor"
        );
    }

    // Preserve or increase the locked ADA.
    const lockedLovelace =
        input.lockedLovelace ?? state.lockedLovelace;

    if (
        typeof lockedLovelace !== "bigint" ||
        lockedLovelace < state.lockedLovelace
    ) {
        throw new Error(
            "Registry locked lovelace cannot decrease"
        );
    }

    // Prevent reuse of the script input as collateral
    // or as a treasury funding input.
    const stateReference =
        getUtxoReference(registryUtxo);

    if (
        isSameOutputReference(
            stateReference,
            getUtxoReference(funding.collateral)
        )
    ) {
        throw new Error(
            "Registry UTxO cannot be used as collateral"
        );
    }

    if (
        funding.fundingUtxos.some(
            utxo => isSameOutputReference(
                stateReference,
                getUtxoReference(utxo)
            )
        )
    ) {
        throw new Error(
            "Registry UTxO cannot be a treasury funding input"
        );
    }

    // Prepare the updated Registry datum.
    const newDatum: SupervisorRegistryDatum = {
        supervisor,
        version: currentDatum.version + 1n,
    };

    const serializedDatum =
        serializeSupervisorRegistryDatum(newDatum);

    const redeemer = serializeRegistrySpendAction({
        type: "UpdateSupervisor",
        newSupervisor: supervisor,
    });

    const requiredSigners = [
        administrator,
        treasury,
    ];

    // EviTrace currently targets Cardano Preprod.
    if (registry.networkId !== 0) {
        throw new Error(
            "Registry update requires a testnet configuration"
        );
    }

    builder.setNetwork("preprod");

    configureTransactionFunding(builder, funding);

    // Consume the current Registry script UTxO.
    builder
        .spendingPlutusScriptV3()
        .txIn(
            registryUtxo.input.txHash,
            registryUtxo.input.outputIndex,
            registryUtxo.output.amount,
            registryUtxo.output.address
        )
        .txInScript(registry.script.code)
        .txInInlineDatumPresent()
        .txInRedeemerValue(redeemer, "Mesh");

    // Explicitly consume a treasury funding input.
    // The validator requires at least one treasury input.
    const treasuryInput = funding.fundingUtxos[0];

    builder.txIn(
        treasuryInput.input.txHash,
        treasuryInput.input.outputIndex,
        treasuryInput.output.amount,
        treasuryInput.output.address
    );

    // Exclude the explicitly consumed treasury input
    // from automatic input selection.
    builder.selectUtxosFrom(
        funding.fundingUtxos.slice(1)
    );

    // Recreate the Registry NFT state.
    builder
        .txOut(
            registry.address,
            [
                {
                    unit: "lovelace",
                    quantity: lockedLovelace.toString(),
                },
                {
                    unit: registry.registryAssetUnit,
                    quantity: "1",
                },
            ]
        )
        .txOutInlineDatumValue(
            serializedDatum,
            "Mesh"
        );

    addRequiredSigners(
        builder,
        requiredSigners
    );

    const unsignedTx = await builder.complete();

    return {
        unsignedTx,
        registryAssetUnit: registry.registryAssetUnit,
        registryAddress: registry.address,
        previousSupervisor: currentDatum.supervisor,
        newSupervisor: supervisor,
        previousVersion: currentDatum.version,
        newVersion: newDatum.version,
        requiredSigners,
    };
}