import type { MeshTxBuilder } from "@meshsdk/core";

import {
    InstitutionKind,
    type EvidenceSpendTxInput,
    type EvidenceSpendTxResult,
    type EvidenceSpendAction,
    type EvidenceDatum,
    type VerificationKeyHash,
} from "./types.js";

import {
    assertCommitment,
} from "./validation.js";

import {
    toAssetUnit,
} from "./assets.js";

import {
    deserializeEvidenceDatum,
} from "./deserialization.js";

import {
    serializeEvidenceDatum,
    serializeEvidenceSpendAction,
} from "./serialization.js";

import {
    assertStateUtxo,
    configureTransactionFunding,
    addRequiredSigners,
    getUtxoReference,
    isSameOutputReference,
} from "./transaction-utils.js";

import {
    resolveDeploymentInstitution,
    resolveEvidenceContract,
    resolveEvidenceAuthorization,
} from "./evidence-authorization.js";

// Resolve and validate the current Evidence state

export function resolveEvidenceSpendContext(
    input: EvidenceSpendTxInput,
    actor: VerificationKeyHash
) {
    const evidence =
        resolveEvidenceContract(input.deployment);

    const institution = resolveDeploymentInstitution(
        input.deployment,
        input.institutionId
    );

    const authorization = resolveEvidenceAuthorization(
        institution,
        input.funding,
        input.registryUtxo,
        actor
    );

    const assetUnit = toAssetUnit(input.assetId);

    if (
        input.assetId.policyId.toLowerCase() !==
        evidence.policyId
    ) {
        throw new Error("Invalid Evidence policy ID");
    }

    const state = assertStateUtxo(
        input.evidenceUtxo,
        evidence.address,
        assetUnit
    );

    const currentDatum =
        deserializeEvidenceDatum(state.inlineDatum);

    if (
        currentDatum.assetName !==
        input.assetId.assetName.toLowerCase()
    ) {
        throw new Error("Evidence datum asset name mismatch");
    }

    // Resolve the current custodian.
    const custodian = input.deployment.institutions.find(
        item =>
            item.institution.treasury.toLowerCase() ===
            currentDatum.custodian
    );

    if (!custodian) {
        throw new Error("Unknown Evidence custodian");
    }

    if (
        currentDatum.assignedExaminer !== null &&
        custodian.institution.kind !==
            InstitutionKind.GovernmentAnalyst
    ) {
        throw new Error("Invalid current examiner assignment");
    }

    const lockedLovelace =
        input.lockedLovelace ?? state.lockedLovelace;

    if (
        typeof lockedLovelace !== "bigint" ||
        lockedLovelace < state.lockedLovelace
    ) {
        throw new Error(
            "Evidence locked lovelace cannot decrease"
        );
    }

    // Prevent overlapping transaction inputs.
    const stateReference =
        getUtxoReference(input.evidenceUtxo);

    const otherUtxos = [
        input.registryUtxo,
        input.funding.collateral,
        ...input.funding.fundingUtxos,
    ];

    if (
        otherUtxos.some(
            utxo => isSameOutputReference(
                stateReference,
                getUtxoReference(utxo)
            )
        )
    ) {
        throw new Error(
            "Evidence state UTxO cannot be reused as another input"
        );
    }

    return {
        evidence,
        institution,
        authorization,
        assetUnit,
        currentDatum,
        lockedLovelace,
        custodian,
    };
}

export type EvidenceSpendContext =
    ReturnType<typeof resolveEvidenceSpendContext>;

// Validate a new event commitment

export function resolveNewEventCommitment(
    currentDatum: EvidenceDatum,
    eventCommitment: string
): string {
    assertCommitment(eventCommitment);

    const commitment = eventCommitment.toLowerCase();

    if (commitment === currentDatum.eventCommitment) {
        throw new Error(
            "New event commitment must differ from previous event"
        );
    }

    return commitment;
}

// Construct the common Evidence spending transaction

export async function completeEvidenceSpend(
    builder: MeshTxBuilder,
    input: EvidenceSpendTxInput,
    context: EvidenceSpendContext,
    newDatum: EvidenceDatum,
    action: EvidenceSpendAction
): Promise<EvidenceSpendTxResult> {

    const {
        evidence,
        authorization,
        assetUnit,
        currentDatum,
        lockedLovelace,
    } = context;

    const serializedDatum =
        serializeEvidenceDatum(newDatum);

    const redeemer =
        serializeEvidenceSpendAction(action);

    builder.setNetwork("preprod");

    configureTransactionFunding(
        builder,
        input.funding
    );

    // Consume the current Evidence script UTxO.
    const evidenceUtxo = input.evidenceUtxo;

    builder
        .spendingPlutusScriptV3()
        .txIn(
            evidenceUtxo.input.txHash,
            evidenceUtxo.input.outputIndex,
            evidenceUtxo.output.amount,
            evidenceUtxo.output.address
        )
        .txInScript(evidence.script.code)
        .txInInlineDatumPresent()
        .txInRedeemerValue(redeemer, "Mesh");

    // Explicitly consume a treasury funding input.
    const treasuryInput =
        input.funding.fundingUtxos[0];

    builder.txIn(
        treasuryInput.input.txHash,
        treasuryInput.input.outputIndex,
        treasuryInput.output.amount,
        treasuryInput.output.address
    );

    builder.selectUtxosFrom(
        input.funding.fundingUtxos.slice(1)
    );

    // Reference the acting institution's current Registry.
    builder.readOnlyTxInReference(
        input.registryUtxo.input.txHash,
        input.registryUtxo.input.outputIndex
    );

    // Preserve the Evidence NFT and update its datum.
    builder
        .txOut(
            evidence.address,
            [
                {
                    unit: "lovelace",
                    quantity: lockedLovelace.toString(),
                },
                {
                    unit: assetUnit,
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
        authorization.requiredSigners
    );

    const unsignedTx = await builder.complete();

    return {
        unsignedTx,
        assetId: {
            policyId:
                input.assetId.policyId.toLowerCase(),
            assetName:
                input.assetId.assetName.toLowerCase(),
        },
        assetUnit,
        evidenceAddress: evidence.address,
        previousDatum: currentDatum,
        datum: newDatum,
        requiredSigners:
            authorization.requiredSigners,
    };
}