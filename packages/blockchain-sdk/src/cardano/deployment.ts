import type {
    CardanoDeploymentInput,
    CardanoDeploymentConfig,
    CardanoNetworkId,
    DeployedInstitution,
} from "./types.js";

import {
    parameterizeSupervisorRegistry,
    parameterizeEvidenceContract,
} from "./contracts.js";

// Shared Cardano deployment configuration
export function createCardanoDeploymentConfig(
    input: CardanoDeploymentInput
): CardanoDeploymentConfig {

    // Validate the selected network.
    if (
        input.network !== "preprod" &&
        input.network !== "preview" &&
        input.network !== "mainnet"
    ) {
        throw new Error("Invalid Cardano network");
    }

    const networkId: CardanoNetworkId =
        input.network === "mainnet" ? 1 : 0;

    // Validate the institution list.
    if (
        !Array.isArray(input.institutions) ||
        input.institutions.length === 0
    ) {
        throw new Error("At least one institution is required");
    }

    const institutionIds = new Set<string>();

    // Generate a Supervisor Registry for each institution.
    const institutions: DeployedInstitution[] =
        input.institutions.map(config => {

            const id = config.id.trim().toLowerCase();

            if (!id) {
                throw new Error("Institution ID cannot be empty");
            }

            if (institutionIds.has(id)) {
                throw new Error("Duplicate institution ID");
            }

            institutionIds.add(id);

            const registry = parameterizeSupervisorRegistry(
                {
                    administrator: config.administrator,
                    treasury: config.treasury,
                    seed: config.seed,
                },
                networkId
            );

            return {
                id,
                administrator:
                    config.administrator.toLowerCase(),

                seed: {
                    transactionId:
                        config.seed.transactionId.toLowerCase(),
                    outputIndex: config.seed.outputIndex,
                },

                institution: {
                    kind: config.kind,
                    treasury: config.treasury.toLowerCase(),
                    registryPolicyId: registry.policyId,
                    registryAssetName: registry.registryAssetName,
                },

                registry,
            };
        });

    // Generate the shared Evidence Contract.
    const evidence = parameterizeEvidenceContract(
        {
            institutions: institutions.map(
                config => config.institution
            ),
        },
        networkId
    );

    return {
        network: input.network,
        networkId,
        institutions,
        evidence,
    };
}