// EviTrace cardano runtime validation

import {
    InstitutionKind,
    type Institution,
    type OutputReference,
    type EvidenceDatum,
    type SupervisorRegistryDatum,
    type SupervisorRegistryParameters,
} from "./types.js";

// Validate hexadecimal data with an exact byte length
export function assertHexLength(
    value: string,
    expectedBytes: number,
    fieldName: string
): void {
    if (
        typeof value !== "string" ||
        !/^[0-9a-fA-F]+$/.test(value) || 
        value.length !== expectedBytes * 2
    ) {
        throw new Error(
            `${fieldName} must be a ${expectedBytes}-byte hexadecimal string`
        );
    }
}

// Validate a cardano verification key hash
export function assertVerificationKeyHash(
    value: string,
    fieldName = "VerificationKeyHash"
): void {
    assertHexLength(value, 28, fieldName);
}

// Validate a cardanoo policy ID
export function assertPolicyId(
    value: string,
    fieldName = "PolicyId"
): void {
    assertHexLength(value, 28, fieldName);
}

// Validate an EviTrace NFT asset name
export function assertAssetName(
    value: string,
    fieldName = "AssetName"
): void {
    assertHexLength(value, 32, fieldName);
}

// Validate a cyrptographic commitment
export function assertCommitment(
    value: string,
    fieldName = "Commitment"
): void {
    assertHexLength(value, 32, fieldName);
}

// Validate a non-negative on-chain state version
export function assertVersion(
    version: bigint
): void {
    if (typeof version !== "bigint" || version < 0n) {
        throw new Error(
            "Version must be a non-negative bigint"
        );
    }
}

// Validate a transaction output reference
export function assertOutputReference(
    reference: OutputReference
): void {
    assertHexLength(
        reference.transactionId,
        32,
        "Transaction ID"
    );

    if (
        !Number.isSafeInteger(reference.outputIndex) ||
        reference.outputIndex < 0
    ) {
        throw new Error(
            "Output index must be a non-negative ssafe integer"
        );
    }
}

// Compare hexadecimal values independently of letter case
function sameHex(
    first: string,
    second: string
): boolean {
    return first.toLowerCase() == second.toLowerCase();
}

// Institutional configuration validation
export function assertInstitution(
    institution: Institution
): void {
    if (
        institution.kind !== InstitutionKind.Police &&
        institution.kind !== InstitutionKind.GovernmentAnalyst
    ) {
        throw new Error("Invalid institution kind");
    }

    assertVerificationKeyHash(
        institution.treasury,
        "Institution treasury"
    );

    assertPolicyId(
        institution.registryPolicyId,
        "Registry policy ID"
    );

    assertAssetName(
        institution.registryAssetName,
        "Registry asset name"
    );
}

export function assertInstitutions(
    institutions: Institution[]
): void {
    if (
        !Array.isArray(institutions) ||
        institutions.length === 0
    ) {
        throw new Error(
            "At least one institution is required"
        );
    }

    const treasuries = new Set<string>();
    const registryPolicies = new Set<string>();

    for (const institution of institutions) {
        assertInstitution(institution);

        const treasury = institution.treasury.toLocaleLowerCase();

        const registryPolicy = institution.registryPolicyId.toLocaleLowerCase();

        if (treasuries.has(treasury)) {
            throw new Error(
                "Duplicate institution treasury"
            );
        }

        if (registryPolicies.has(registryPolicy)) {
            throw new Error(
                "Duplicate registry policy ID"
            );
        }

        treasuries.add(treasury);
        registryPolicies.add(registryPolicy);
    }
}

// Supervisor Registry validation
export function assertSupervisorRegistryParameters(
    parameters: SupervisorRegistryParameters
): void {
    assertVerificationKeyHash(
        parameters.administrator,
        "Administrator"
    );

    assertVerificationKeyHash(
        parameters.treasury,
        "Treasury"
    );

    assertOutputReference(parameters.seed);

    if (
        sameHex(
            parameters.administrator,
            parameters.treasury
        )
    ) {
        throw new Error(
            "Administrator and treasury must be different"
        );
    }
}

export function assertSupervisorRegistryDatum(
    datum: SupervisorRegistryDatum
): void {
    assertVerificationKeyHash(
        datum.supervisor,
        "Supervisor"
    );

    assertVersion(datum.version);
}

// Evidence datum validation
export function assertEvidenceDatum(
    datum: EvidenceDatum
): void {
    assertAssetName(datum.assetName);

    assertCommitment(
        datum.caseLinkCommitment,
        "Case link commitment"
    );

    assertCommitment(
        datum.evidenceCommitment,
        "Evidence commitment"
    );

    assertVerificationKeyHash(
        datum.custodian,
        "Custodian"
    );

    if (datum.assignedExaminer !== null) {
        assertVerificationKeyHash(
            datum.assignedExaminer,
            "Assigned examiner"
        );

        if (
            sameHex(
                datum.assignedExaminer,
                datum.custodian
            )
        ) {
            throw new Error(
                "Assigned examiner cannot be the custodian treasury"
            );
        }
    }

    if (datum.pendingRecipient !== null) {
        assertVerificationKeyHash(
            datum.pendingRecipient,
            "Pending recipient"
        );

        if (
            sameHex(
                datum.pendingRecipient,
                datum.custodian
            )
        ) {
            throw new Error(
                "Pending recipient cannot be the current custodian"
            );
        }
    }

    if (datum.reportCommitment !== null) {
        assertCommitment(
            datum.reportCommitment,
            "Report commitment"
        );
    }

    assertCommitment(
        datum.eventCommitment,
        "Event commitment"
    );

    assertVersion(datum.version);
}
