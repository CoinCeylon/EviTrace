import {
    buildAcceptEvidenceTransferTx,
    buildAssignExaminerTx,
    buildRecordReportTx
} from "@evitrace/blockchain-sdk";

import {
    fetchRegistryState,
    fetchEvidenceState
} from "./state.mjs";

import { referenceKey } from "./treasury.mjs";

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

function assertCommitment(value) {
    requireThat(
        typeof value === "string" &&
        /^[a-f0-9]{64}$/.test(value),
        "Invalid commitment"
    );
}

function assertKeyHash(value) {
    requireThat(
        typeof value === "string" &&
        /^[a-f0-9]{56}$/.test(value),
        "Invalid payment key hash"
    );
}

export async function buildGadEvidenceOperation({
    adapter,
    deployment,
    funding,
    operationType,
    assetId,
    expectedEvidenceRef,
    expectedRegistryRef,
    officer,
    examiner,
    eventCommitment,
    reportCommitment
}) {
    requireThat(
        [
            "ACCEPT_EVIDENCE",
            "ASSIGN_EXAMINER",
            "RECORD_REPORT"
        ].includes(operationType),
        "Unsupported evidence operation"
    );

    assertCommitment(eventCommitment);

    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    const policeB = deployment.institutions.find(
        item => item.id === "police-b"
    );

    requireThat(
        gad && policeB,
        "Required institutions unavailable"
    );

    requireThat(
        funding.treasury === gad.institution.treasury,
        "Incorrect institutional Treasury"
    );

    const [registry, evidence] = await Promise.all([
        fetchRegistryState(
            adapter.provider,
            deployment
        ),

        fetchEvidenceState(
            adapter.provider,
            deployment,
            assetId
        )
    ]);

    requireThat(
        referenceKey(evidence.utxo.input) ===
        referenceKey(expectedEvidenceRef),
        "Evidence state changed; review again"
    );

    requireThat(
        referenceKey(registry.utxo.input) ===
        referenceKey(expectedRegistryRef),
        "Supervisor Registry changed; review again"
    );

    const datum = evidence.datum;
    const treasury = gad.institution.treasury;
    const supervisor = registry.datum.supervisor;

    const common = {
        deployment,
        institutionId: "gad",
        funding,
        registryUtxo: registry.utxo,
        evidenceUtxo: evidence.utxo,
        assetId: evidence.assetId,
        eventCommitment
    };

    const reservationEntries = [
        ...funding.fundingUtxos.map(utxo => ({
            reference: utxo.input,
            purpose: "funding"
        })),

        {
            reference: funding.collateral.input,
            purpose: "collateral"
        },

        {
            reference: evidence.utxo.input,
            purpose: "evidence-state"
        }
    ];

    const reservedKeys = reservationEntries.map(
        entry => referenceKey(entry.reference)
    );

    requireThat(
        new Set(reservedKeys).size === reservedKeys.length,
        "Duplicate transaction input"
    );

    requireThat(
        !reservedKeys.includes(referenceKey(gad.seed)),
        "Registry seed cannot fund evidence operations"
    );

    requireThat(
        !reservedKeys.includes(
            referenceKey(registry.utxo.input)
        ),
        "Registry reference cannot be spent"
    );

    let result;
    let actor;

    if (operationType === "ACCEPT_EVIDENCE") {
        assertKeyHash(officer);

        requireThat(
            datum.custodian ===
                policeB.institution.treasury,
            "Evidence is not held by Police B"
        );

        requireThat(
            datum.pendingRecipient === treasury,
            "Evidence transfer is not intended for GAD"
        );

        actor = officer;

        result = await buildAcceptEvidenceTransferTx(
            adapter.createBuilder(),
            {
                ...common,
                officer
            }
        );

    } else if (operationType === "ASSIGN_EXAMINER") {
        assertKeyHash(officer);
        assertKeyHash(examiner);

        requireThat(
            datum.custodian === treasury &&
            datum.pendingRecipient === null,
            "Confirmed GAD custody required"
        );

        // GAD application policy:
        // An existing confirmed assignment is locked.

        requireThat(
            datum.assignedExaminer === null,
            "Examiner assignment is already locked"
        );

        actor = officer;

        result = await buildAssignExaminerTx(
            adapter.createBuilder(),
            {
                ...common,
                officer,
                examiner
            }
        );

    } else {
        assertKeyHash(examiner);
        assertCommitment(reportCommitment);

        requireThat(
            datum.custodian === treasury &&
            datum.pendingRecipient === null,
            "Confirmed GAD custody required"
        );

        requireThat(
            datum.assignedExaminer === examiner,
            "Only the assigned examiner may record the report"
        );

        actor = examiner;

        result = await buildRecordReportTx(
            adapter.createBuilder(),
            {
                ...common,
                examiner,
                reportCommitment
            }
        );
    }

    const expectedSigners =
        [actor, supervisor, treasury].sort();

    requireThat(
        JSON.stringify(
            [...result.requiredSigners].sort()
        ) === JSON.stringify(expectedSigners),
        "Unexpected transaction signers"
    );

    return {
        operationType,

        unsignedTx: result.unsignedTx,

        requiredSigners: result.requiredSigners,

        expectedState: {
            address: result.evidenceAddress,
            assetUnit: result.assetUnit,
            datum: result.datum
        },

        previousState: result.previousDatum,

        registryReference: registry.utxo.input,

        reservationEntries,

        signerRoles: {
            initiator: actor,
            supervisor,
            treasury
        }
    };
}
