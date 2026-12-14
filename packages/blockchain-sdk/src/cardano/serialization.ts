// EviTrace Cardano Plutus Data serialization

import {
    mConStr0,
    mConStr1,
    mConStr2,
    mConStr3,
    serializeData,
    type Data,
} from "@meshsdk/core";

import {
    InstitutionKind,
    type Institution,
    type OutputReference,
    type SupervisorRegistryParameters,
    type SupervisorRegistryDatum,
    type RegistryMintAction,
    type RegistrySpendAction,
    type EvidenceValidatorParameters,
    type EvidenceDatum,
    type EvidenceMintAction,
    type EvidenceSpendAction,
} from "./types.js";

import {
    assertInstitution,
    assertInstitutions,
    assertOutputReference,
    assertSupervisorRegistryParameters,
    assertSupervisorRegistryDatum,
    assertVerificationKeyHash,
    assertEvidenceDatum,
    assertCommitment,
} from "./validation.js";

// Common Plutus Data serializers

// Convert native Mesh Data into CBOR.

export function encodePlutusData(
    data: Data
): string {
    return serializeData(data, "Mesh");
}

// Aiken Option encoding:
// Some = Constructor 0
// None = Constructor 1

export function serializeOption(
    value: Data | null
): Data {
    if (value === null) {
        return mConStr1([]);
    }

    return mConStr0([value]);
}

// Aiken OutputReference:
// Constructor 0(transaction_id, output_index)

export function serializeOutputReference(
    reference: OutputReference
): Data {
    assertOutputReference(reference);

    return mConStr0([
        reference.transactionId.toLowerCase(),
        BigInt(reference.outputIndex),
    ]);
}

// Institution serializers

// Police = Constructor 0
// GovernmentAnalyst = Constructor 1

export function serializeInstitutionKind(
    kind: InstitutionKind
): Data {
    switch (kind) {
        case InstitutionKind.Police:
            return mConStr0([]);

        case InstitutionKind.GovernmentAnalyst:
            return mConStr1([]);

        default:
            throw new Error("Invalid institution kind");
    }
}

// Institution:
// Constructor 0(
//     kind,
//     treasury,
//     registry_policy_id,
//     registry_asset_name
// )

export function serializeInstitution(
    institution: Institution
): Data {
    assertInstitution(institution);

    return mConStr0([
        serializeInstitutionKind(institution.kind),
        institution.treasury.toLowerCase(),
        institution.registryPolicyId.toLowerCase(),
        institution.registryAssetName.toLowerCase(),
    ]);
}

// Serialize the ordered institution list.

export function serializeInstitutions(
    institutions: Institution[]
): Data[] {
    assertInstitutions(institutions);

    return institutions.map(
        institution => serializeInstitution(institution)
    );
}

// Supervisor Registry serializers

// Parameters must follow the exact blueprint order:
// administrator, treasury, seed.

export function serializeSupervisorRegistryParameters(
    parameters: SupervisorRegistryParameters
): Data[] {
    assertSupervisorRegistryParameters(parameters);

    return [
        parameters.administrator.toLowerCase(),
        parameters.treasury.toLowerCase(),
        serializeOutputReference(parameters.seed),
    ];
}

// SupervisorRegistryDatum:
// Constructor 0(supervisor, version)

export function serializeSupervisorRegistryDatum(
    datum: SupervisorRegistryDatum
): Data {
    assertSupervisorRegistryDatum(datum);

    return mConStr0([
        datum.supervisor.toLowerCase(),
        datum.version,
    ]);
}

// InitializeRegistry:
// Constructor 0()

export function serializeRegistryMintAction(
    action: RegistryMintAction
): Data {
    if (action.type !== "InitializeRegistry") {
        throw new Error("Invalid registry mint action");
    }

    return mConStr0([]);
}

// UpdateSupervisor:
// Constructor 0(new_supervisor)

export function serializeRegistrySpendAction(
    action: RegistrySpendAction
): Data {
    if (action.type !== "UpdateSupervisor") {
        throw new Error("Invalid registry spend action");
    }

    assertVerificationKeyHash(
        action.newSupervisor,
        "New supervisor"
    );

    return mConStr0([
        action.newSupervisor.toLowerCase(),
    ]);
}

// Evidence Validator serializers

// The validator accepts one parameter:
// List<Institution>

export function serializeEvidenceValidatorParameters(
    parameters: EvidenceValidatorParameters
): Data[] {
    return [
        serializeInstitutions(parameters.institutions),
    ];
}

// EvidenceDatum:
// Constructor 0(
//     asset_name,
//     case_link_commitment,
//     evidence_commitment,
//     custodian,
//     assigned_examiner,
//     pending_recipient,
//     report_commitment,
//     event_commitment,
//     version
// )

export function serializeEvidenceDatum(
    datum: EvidenceDatum
): Data {
    assertEvidenceDatum(datum);

    return mConStr0([
        datum.assetName.toLowerCase(),
        datum.caseLinkCommitment.toLowerCase(),
        datum.evidenceCommitment.toLowerCase(),
        datum.custodian.toLowerCase(),

        serializeOption(
            datum.assignedExaminer === null
                ? null
                : datum.assignedExaminer.toLowerCase()
        ),

        serializeOption(
            datum.pendingRecipient === null
                ? null
                : datum.pendingRecipient.toLowerCase()
        ),

        serializeOption(
            datum.reportCommitment === null
                ? null
                : datum.reportCommitment.toLowerCase()
        ),

        datum.eventCommitment.toLowerCase(),
        datum.version,
    ]);
}

// Evidence mint action

// RegisterEvidence:
// Constructor 0(seed, officer)

export function serializeEvidenceMintAction(
    action: EvidenceMintAction
): Data {
    if (action.type !== "RegisterEvidence") {
        throw new Error("Invalid evidence mint action");
    }

    assertOutputReference(action.seed);

    assertVerificationKeyHash(
        action.officer,
        "Registering officer"
    );

    return mConStr0([
        serializeOutputReference(action.seed),
        action.officer.toLowerCase(),
    ]);
}

// Evidence spending actions

export function serializeEvidenceSpendAction(
    action: EvidenceSpendAction
): Data {
    switch (action.type) {

        // InitiateTransfer:
        // Constructor 0(
        //     officer,
        //     recipient,
        //     event_commitment
        // )

        case "InitiateTransfer": {
            assertVerificationKeyHash(
                action.officer,
                "Initiating officer"
            );

            assertVerificationKeyHash(
                action.recipient,
                "Transfer recipient"
            );

            assertCommitment(
                action.eventCommitment,
                "Event commitment"
            );

            return mConStr0([
                action.officer.toLowerCase(),
                action.recipient.toLowerCase(),
                action.eventCommitment.toLowerCase(),
            ]);
        }

        // AcceptTransfer:
        // Constructor 1(
        //     officer,
        //     event_commitment
        // )

        case "AcceptTransfer": {
            assertVerificationKeyHash(
                action.officer,
                "Accepting officer"
            );

            assertCommitment(
                action.eventCommitment,
                "Event commitment"
            );

            return mConStr1([
                action.officer.toLowerCase(),
                action.eventCommitment.toLowerCase(),
            ]);
        }

        // AssignExaminer:
        // Constructor 2(
        //     officer,
        //     examiner,
        //     event_commitment
        // )

        case "AssignExaminer": {
            assertVerificationKeyHash(
                action.officer,
                "Assigning officer"
            );

            assertVerificationKeyHash(
                action.examiner,
                "Assigned examiner"
            );

            assertCommitment(
                action.eventCommitment,
                "Event commitment"
            );

            return mConStr2([
                action.officer.toLowerCase(),
                action.examiner.toLowerCase(),
                action.eventCommitment.toLowerCase(),
            ]);
        }

        // RecordReport:
        // Constructor 3(
        //     examiner,
        //     report_commitment,
        //     event_commitment
        // )

        case "RecordReport": {
            assertVerificationKeyHash(
                action.examiner,
                "Reporting examiner"
            );

            assertCommitment(
                action.reportCommitment,
                "Report commitment"
            );

            assertCommitment(
                action.eventCommitment,
                "Event commitment"
            );

            return mConStr3([
                action.examiner.toLowerCase(),
                action.reportCommitment.toLowerCase(),
                action.eventCommitment.toLowerCase(),
            ]);
        }

        default:
            throw new Error("Invalid evidence spending action");
    }
}
