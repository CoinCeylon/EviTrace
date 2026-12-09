import type { UTxO } from "@meshsdk/core";

import type {
    CardanoDeploymentConfig,
    DeployedInstitution,
    TransactionFunding,
    VerificationKeyHash,
    ParameterizedContract,
} from "./types.js";

import {
    assertVerificationKeyHash,
} from "./validation.js";

import {
    parameterizeEvidenceContract,
    parameterizeSupervisorRegistry,
} from "./contracts.js";

import {
    deserializeSupervisorRegistryDatum,
} from "./deserialization.js";

import {
    assertTransactionFunding,
    assertStateUtxo,
    getUtxoReference,
    isSameOutputReference,
} from "./transaction-utils.js";

// Resolve an institution from the shared deployment.
export function resolveDeploymentInstitution(
    deployment: CardanoDeploymentConfig,
    institutionId: string
): DeployedInstitution {

    const id = institutionId.trim().toLowerCase();

    const institution = deployment.institutions.find(
        item => item.id === id
    );

    if (!institution) {
        throw new Error("Unknown institution");
    }

    return institution;
}

// Reconstruct and validate the shared Evidence contract.
export function resolveEvidenceContract(
    deployment: CardanoDeploymentConfig
): ParameterizedContract {

    if (
        deployment.network !== "preprod" ||
        deployment.networkId !== 0
    ) {
        throw new Error(
            "Evidence transactions require Preprod"
        );
    }

    const evidence = parameterizeEvidenceContract(
        {
            institutions: deployment.institutions.map(
                item => item.institution
            ),
        },
        deployment.networkId
    );

    if (
        evidence.policyId !== deployment.evidence.policyId ||
        evidence.address !== deployment.evidence.address
    ) {
        throw new Error(
            "Invalid Evidence contract configuration"
        );
    }

    return evidence;
}

// Resolve and validate the current authorization identities.
export function resolveEvidenceAuthorization(
    institution: DeployedInstitution,
    funding: TransactionFunding,
    registryUtxo: UTxO,
    actor: VerificationKeyHash
): {
    treasury: VerificationKeyHash;
    supervisor: VerificationKeyHash;
    actor: VerificationKeyHash;
    requiredSigners: VerificationKeyHash[];
} {

    const treasury =
        institution.institution.treasury.toLowerCase();

    const operationalActor = actor.toLowerCase();

    assertVerificationKeyHash(operationalActor);

    if (funding.treasury.toLowerCase() !== treasury) {
        throw new Error(
            "Funding treasury does not match institution treasury"
        );
    }

    assertTransactionFunding(funding);

    // Verify the institution's Registry contract.
    const registry = parameterizeSupervisorRegistry(
        {
            administrator: institution.administrator,
            treasury,
            seed: institution.seed,
        },
        institution.registry.networkId
    );

    if (
        registry.networkId !== 0 ||
        registry.policyId !==
            institution.institution.registryPolicyId ||
        registry.registryAssetName !==
            institution.institution.registryAssetName ||
        registry.policyId !== institution.registry.policyId ||
        registry.address !== institution.registry.address ||
        registry.registryAssetUnit !==
            institution.registry.registryAssetUnit
    ) {
        throw new Error(
            "Invalid institution Registry configuration"
        );
    }

    const registryState = assertStateUtxo(
        registryUtxo,
        registry.address,
        registry.registryAssetUnit
    );

    const registryDatum =
        deserializeSupervisorRegistryDatum(
            registryState.inlineDatum
        );

    const supervisor = registryDatum.supervisor;

    // Require three distinct signing identities.
    if (
        new Set([
            operationalActor,
            supervisor,
            treasury,
        ]).size !== 3
    ) {
        throw new Error(
            "Actor, supervisor and treasury must be distinct"
        );
    }

    // Prevent the reference input from also being consumed.
    const registryReference =
        getUtxoReference(registryUtxo);

    const treasuryUtxos = [
        ...funding.fundingUtxos,
        funding.collateral,
    ];

    if (
        treasuryUtxos.some(
            utxo => isSameOutputReference(
                registryReference,
                getUtxoReference(utxo)
            )
        )
    ) {
        throw new Error(
            "Registry reference cannot be a funding or collateral input"
        );
    }

    return {
        treasury,
        supervisor,
        actor: operationalActor,
        requiredSigners: [
            operationalActor,
            supervisor,
            treasury,
        ],
    };
}