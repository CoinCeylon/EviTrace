import type { MeshTxBuilder } from "@meshsdk/core";

import {
    InstitutionKind,
    type RegisterEvidenceTxInput,
    type RegisterEvidenceTxResult,
    type EvidenceDatum,
    type InitiateEvidenceTransferTxInput,
    type EvidenceSpendTxResult,
    type AcceptEvidenceTransferTxInput,
    type AssignExaminerTxInput,
    type RecordReportTxInput,
} from "./types.js";

import {
    assertCommitment,
    assertOutputReference,
    assertVerificationKeyHash,
} from "./validation.js";

import {
    createEvidenceAssetId,
    toAssetUnit,
} from "./assets.js";

import {
    serializeEvidenceDatum,
    serializeEvidenceMintAction,
} from "./serialization.js";

import {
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

import {
    resolveEvidenceSpendContext,
    resolveNewEventCommitment,
    completeEvidenceSpend,
} from "./evidence-spending.js";

// Register Evidence transaction

export async function buildRegisterEvidenceTx(
    builder: MeshTxBuilder,
    input: RegisterEvidenceTxInput
): Promise<RegisterEvidenceTxResult> {

    const {
        deployment,
        institutionId,
        funding,
        registryUtxo,
        seed,
        officer,
        lockedLovelace,
    } = input;

    // Only Police institutions may register evidence.
    const institution = resolveDeploymentInstitution(
        deployment,
        institutionId
    );

    if (
        institution.institution.kind !==
            InstitutionKind.Police
    ) {
        throw new Error(
            "Only Police institutions can register evidence"
        );
    }

    const evidence =
        resolveEvidenceContract(deployment);

    const authorization =
        resolveEvidenceAuthorization(
            institution,
            funding,
            registryUtxo,
            officer
        );

    // Validate commitments and seed reference.
    assertCommitment(input.caseLinkCommitment);
    assertCommitment(input.evidenceCommitment);
    assertCommitment(input.eventCommitment);
    assertOutputReference(seed);

    if (
        typeof lockedLovelace !== "bigint" ||
        lockedLovelace <= 0n
    ) {
        throw new Error(
            "Locked lovelace must be a positive bigint"
        );
    }

    // The seed must be a Treasury-owned funding UTxO.
    const seedUtxo = funding.fundingUtxos.find(
        utxo => isSameOutputReference(
            getUtxoReference(utxo),
            seed
        )
    );

    if (!seedUtxo) {
        throw new Error(
            "Evidence seed UTxO is missing from treasury funding"
        );
    }

    const extraFundingUtxos =
        funding.fundingUtxos.filter(
            utxo => !isSameOutputReference(
                getUtxoReference(utxo),
                seed
            )
        );

    // Derive the unique Evidence NFT identity.
    const assetId = createEvidenceAssetId(
        evidence.policyId,
        seed
    );

    const assetUnit = toAssetUnit(assetId);

    // Construct the initial Evidence state.
    const datum: EvidenceDatum = {
        assetName: assetId.assetName,

        caseLinkCommitment:
            input.caseLinkCommitment.toLowerCase(),

        evidenceCommitment:
            input.evidenceCommitment.toLowerCase(),

        custodian: authorization.treasury,

        assignedExaminer: null,
        pendingRecipient: null,
        reportCommitment: null,

        eventCommitment:
            input.eventCommitment.toLowerCase(),

        version: 0n,
    };

    const serializedDatum =
        serializeEvidenceDatum(datum);

    const redeemer = serializeEvidenceMintAction({
        type: "RegisterEvidence",
        seed,
        officer: authorization.actor,
    });

    builder.setNetwork("preprod");

    configureTransactionFunding(builder, funding);

    // Consume the mandatory seed UTxO.
    builder.txIn(
        seedUtxo.input.txHash,
        seedUtxo.input.outputIndex,
        seedUtxo.output.amount,
        seedUtxo.output.address
    );

    builder.selectUtxosFrom(extraFundingUtxos);

    // Reference the current Supervisor Registry.
    builder.readOnlyTxInReference(
        registryUtxo.input.txHash,
        registryUtxo.input.outputIndex
    );

    // Mint exactly one Evidence NFT.
    builder
        .mintPlutusScriptV3()
        .mint(
            "1",
            assetId.policyId,
            assetId.assetName
        )
        .mintingScript(evidence.script.code)
        .mintRedeemerValue(redeemer, "Mesh");

    // Lock the Evidence NFT at the Evidence script.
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
        assetId,
        assetUnit,
        evidenceAddress: evidence.address,
        datum,
        requiredSigners:
            authorization.requiredSigners,
    };
}

// Initiate Evidence Transfer transaction

export async function buildInitiateEvidenceTransferTx(
    builder: MeshTxBuilder,
    input: InitiateEvidenceTransferTxInput
): Promise<EvidenceSpendTxResult> {

    const context = resolveEvidenceSpendContext(
        input,
        input.officer
    );

    const {
        currentDatum,
        authorization,
    } = context;

    // Only the current custodian can initiate a transfer.
    if (
        currentDatum.custodian !==
        authorization.treasury
    ) {
        throw new Error(
            "Only the current custodian can initiate a transfer"
        );
    }

    // Prevent multiple simultaneous transfers.
    if (currentDatum.pendingRecipient !== null) {
        throw new Error(
            "Evidence already has a pending transfer"
        );
    }

    const recipientInstitution =
        resolveDeploymentInstitution(
            input.deployment,
            input.recipientInstitutionId
        );

    const recipient =
        recipientInstitution.institution.treasury
            .toLowerCase();

    if (recipient === currentDatum.custodian) {
        throw new Error(
            "Transfer recipient must differ from current custodian"
        );
    }

    const eventCommitment =
        resolveNewEventCommitment(
            currentDatum,
            input.eventCommitment
        );

    // Preserve the current custodian until acceptance.
    const newDatum: EvidenceDatum = {
        ...currentDatum,
        pendingRecipient: recipient,
        eventCommitment,
        version: currentDatum.version + 1n,
    };

    return completeEvidenceSpend(
        builder,
        input,
        context,
        newDatum,
        {
            type: "InitiateTransfer",
            officer: authorization.actor,
            recipient,
            eventCommitment,
        }
    );
}

// Accept Evidence Transfer transaction
export async function buildAcceptEvidenceTransferTx(
    builder: MeshTxBuilder,
    input: AcceptEvidenceTransferTxInput
): Promise<EvidenceSpendTxResult> {

    const context = resolveEvidenceSpendContext(
        input,
        input.officer
    );

    const {
        currentDatum,
        authorization,
    } = context;

    // A pending transfer must exist.
    if (currentDatum.pendingRecipient === null) {
        throw new Error(
            "Evidence has no pending transfer"
        );
    }

    // Only the intended recipient may accept.
    if (
        currentDatum.pendingRecipient !==
        authorization.treasury
    ) {
        throw new Error(
            "Only the pending recipient can accept the transfer"
        );
    }

    const eventCommitment =
        resolveNewEventCommitment(
            currentDatum,
            input.eventCommitment
        );

    // Transfer custody to the intended recipient.
    const newDatum: EvidenceDatum = {
        ...currentDatum,

        custodian: authorization.treasury,

        pendingRecipient: null,

        assignedExaminer: null,

        eventCommitment,

        version: currentDatum.version + 1n,
    };

    return completeEvidenceSpend(
        builder,
        input,
        context,
        newDatum,
        {
            type: "AcceptTransfer",
            officer: authorization.actor,
            eventCommitment,
        }
    );
}

// Assign Examiner transaction
export async function buildAssignExaminerTx(
    builder: MeshTxBuilder,
    input: AssignExaminerTxInput
): Promise<EvidenceSpendTxResult> {

    const context = resolveEvidenceSpendContext(
        input,
        input.officer
    );

    const {
        institution,
        currentDatum,
        authorization,
    } = context;

    // Only GAD institutions may assign examiners.
    if (
        institution.institution.kind !==
        InstitutionKind.GovernmentAnalyst
    ) {
        throw new Error(
            "Only GAD institutions can assign examiners"
        );
    }

    // The acting institution must be the current custodian.
    if (
        currentDatum.custodian !==
        authorization.treasury
    ) {
        throw new Error(
            "Only the current custodian can assign an examiner"
        );
    }

    // Prevent assignment during a pending transfer.
    if (currentDatum.pendingRecipient !== null) {
        throw new Error(
            "Cannot assign examiner during a pending transfer"
        );
    }

    // Prevent assignment after a report has been recorded.
    if (currentDatum.reportCommitment !== null) {
        throw new Error(
            "Cannot assign examiner after a report is recorded"
        );
    }

    // Validate the new examiner identity.
    assertVerificationKeyHash(input.examiner);

    const examiner = input.examiner.toLowerCase();

    // Examiner must be independent of the authorizing roles.
    if (
        authorization.requiredSigners.includes(examiner)
    ) {
        throw new Error(
            "Examiner must differ from officer, supervisor and treasury"
        );
    }

    // Prevent assigning the same examiner again.
    if (examiner === currentDatum.assignedExaminer) {
        throw new Error(
            "New examiner must differ from current examiner"
        );
    }

    const eventCommitment =
        resolveNewEventCommitment(
            currentDatum,
            input.eventCommitment
        );

    // Update only the examiner assignment and event state.
    const newDatum: EvidenceDatum = {
        ...currentDatum,
        assignedExaminer: examiner,
        eventCommitment,
        version: currentDatum.version + 1n,
    };

    return completeEvidenceSpend(
        builder,
        input,
        context,
        newDatum,
        {
            type: "AssignExaminer",
            officer: authorization.actor,
            examiner,
            eventCommitment,
        }
    );
}

// Record Examination Report transaction

export async function buildRecordReportTx(
    builder: MeshTxBuilder,
    input: RecordReportTxInput
): Promise<EvidenceSpendTxResult> {

    const context = resolveEvidenceSpendContext(
        input,
        input.examiner
    );

    const {
        institution,
        currentDatum,
        authorization,
    } = context;

    // Only GAD institutions may record examination reports.
    if (
        institution.institution.kind !==
        InstitutionKind.GovernmentAnalyst
    ) {
        throw new Error(
            "Only GAD institutions can record examination reports"
        );
    }

    // The acting institution must be the current custodian.
    if (
        currentDatum.custodian !==
        authorization.treasury
    ) {
        throw new Error(
            "Only the current custodian can record a report"
        );
    }

    // Prevent report recording during a pending transfer.
    if (currentDatum.pendingRecipient !== null) {
        throw new Error(
            "Cannot record report during a pending transfer"
        );
    }

    // Prevent overwriting an existing report commitment.
    if (currentDatum.reportCommitment !== null) {
        throw new Error(
            "Examination report is already recorded"
        );
    }

    // Only the assigned examiner may record the report.
    if (
        currentDatum.assignedExaminer !==
        authorization.actor
    ) {
        throw new Error(
            "Only the assigned examiner can record the report"
        );
    }

    // Validate the report commitment.
    assertCommitment(input.reportCommitment);

    const reportCommitment =
        input.reportCommitment.toLowerCase();

    const eventCommitment =
        resolveNewEventCommitment(
            currentDatum,
            input.eventCommitment
        );

    // Preserve the Evidence state and record the report.
    const newDatum: EvidenceDatum = {
        ...currentDatum,
        reportCommitment,
        eventCommitment,
        version: currentDatum.version + 1n,
    };

    return completeEvidenceSpend(
        builder,
        input,
        context,
        newDatum,
        {
            type: "RecordReport",
            examiner: authorization.actor,
            reportCommitment,
            eventCommitment,
        }
    );
}