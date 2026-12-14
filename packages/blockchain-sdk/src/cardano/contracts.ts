// EviTrace cardano samrt contract parameterization

import {
    applyParamsToScript,
    resolveScriptHash,
    serializePlutusScript,
    resolvePlutusScriptHash,
} from "@meshsdk/core";

import {
    type CardanoNetworkId,
    type SupervisorRegistryParameters,
    type SupervisorRegistryContract,
    type EvidenceValidatorParameters,
    type ParameterizedContract,
} from "./types.js";

import {
    assertPolicyId,
} from "./validation.js";

import {
    serializeSupervisorRegistryParameters,
    serializeEvidenceValidatorParameters,
} from "./serialization.js";

import {
    deriveAssetName,
    toAssetUnit,
} from "./assets.js";

import {
    SUPERVISOR_REGISTRY_CONTRACT,
    EVIDENCE_CONTRACT,
} from "./generated/contracts.generated.js";

// Supervisor Regsitry parameterization
export function parameterizeSupervisorRegistry(
    parameters: SupervisorRegistryParameters,
    networkId: CardanoNetworkId = 0,
): SupervisorRegistryContract {

    // Validate the network ID at runtime
    if (networkId !==0 && networkId !==1) {
        throw new Error("Invalid Cardano network ID");
    }

    // Validate an  serialize contracts parameters
    const serializedParameters = serializeSupervisorRegistryParameters(parameters);

    // Apply parameters to the original Aiken compiled code
    const code = applyParamsToScript(
        SUPERVISOR_REGISTRY_CONTRACT.compiledCode,
        serializedParameters,
        "Mesh"
    );

    const script = {
        code,
        version: "V3" as const,
    };

    // Calculate the parameterized script hash
    const policyId = resolveScriptHash(
        script.code,
        script.version
    ).toLowerCase();

    assertPolicyId(policyId);

    // Generate the canonical script address without staking
    const {address} = serializePlutusScript(
        script,
        undefined,
        networkId
    );

    // Verify that the address contains the expected script hash
    const addressHash = resolvePlutusScriptHash(address).toLocaleLowerCase();

    if (addressHash !== policyId) {
        throw new Error(
            "Supervisor Registry address hash does not match policy ID"
        );
    }

    // Generate the deterministric Registry NFT identity
    const registryAssetName = deriveAssetName (
        parameters.seed 
    );

    const registryAssetUnit = toAssetUnit( {
        policyId,
        assetName: registryAssetName,
    });

    // Return the complete registry contract configuration 
    return {
        script,
        policyId,
        address,
        networkId,
        registryAssetName,
        registryAssetUnit,
    };
}

// Evidence smart contract parameterization
export function parameterizeEvidenceContract(
    parameters: EvidenceValidatorParameters,
    networkId: CardanoNetworkId = 0
): ParameterizedContract {

    // Validate the network ID
    if (networkId !== 0 && networkId !==1) {
        throw new Error("Invalid Cardano network ID");
    }

    // Validate and serialize institution configurations
    const serializedParameters = serializeEvidenceValidatorParameters(parameters);

    // Apply institution parameters to the compiled script
    const code = applyParamsToScript(
        EVIDENCE_CONTRACT.compiledCode,
        serializedParameters,
        "Mesh"
    );

    const script = {
        code,
        version: "V3" as const,
    };

    // Calculate the evidence policy ID
    const policyId = resolveScriptHash(
        script.code,
        script.version
    ). toLowerCase();

    assertPolicyId(policyId);

    // Generate the canonical script address
    const {address} = serializePlutusScript(
        script,
        undefined,
        networkId
    );

    // Verify script address consistency
    const addressHash = resolvePlutusScriptHash(address).toLowerCase();

    if(addressHash !== policyId) {
        throw new Error(
            "Evidence address hash does not watch policy ID"
        );
    }

    return {
        script,
        policyId,
        address,
        networkId,
    };
}