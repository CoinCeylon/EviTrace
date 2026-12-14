import type {
    EvidenceDatum,
} from "./types.js";

import type {
    EvidenceState,
    EvidenceEventType,
    EvidenceHistoryEntry,
    CustodyHistoryEntry,
    CommitmentVerificationResult,
    EvidenceAuditCheck,
} from "./audit-types.js";

import {
    assertCommitment,
} from "./validation.js";


// Identify the observable state transition.

export function classifyEvidenceTransition(
    previous: EvidenceDatum | null,
    current: EvidenceDatum
): EvidenceEventType {

    if (previous === null) {

        return (
            current.version === 0n &&
            current.pendingRecipient === null &&
            current.assignedExaminer === null &&
            current.reportCommitment === null
        )
            ? "REGISTER_EVIDENCE"
            : "UNKNOWN";
    }

    if (
        current.version !== previous.version + 1n ||
        current.assetName !== previous.assetName ||
        current.caseLinkCommitment !==
            previous.caseLinkCommitment ||
        current.evidenceCommitment !==
            previous.evidenceCommitment ||
        current.eventCommitment === previous.eventCommitment
    ) {

        return "UNKNOWN";
    }


    // Custody transfer initiation.

    if (
        previous.pendingRecipient === null &&
        current.pendingRecipient !== null &&
        previous.custodian === current.custodian &&
        previous.assignedExaminer === current.assignedExaminer &&
        previous.reportCommitment === current.reportCommitment
    ) {

        return "INITIATE_TRANSFER";
    }


    // Custody transfer acceptance.

    if (
        previous.pendingRecipient !== null &&
        current.custodian === previous.pendingRecipient &&
        current.pendingRecipient === null &&
        previous.custodian !== current.custodian &&
        current.reportCommitment === previous.reportCommitment
    ) {

        return "ACCEPT_TRANSFER";
    }


    // Examiner assignment.

    if (
        previous.assignedExaminer !== current.assignedExaminer &&
        current.assignedExaminer !== null &&
        previous.custodian === current.custodian &&
        previous.pendingRecipient === current.pendingRecipient &&
        previous.reportCommitment === current.reportCommitment
    ) {

        return "ASSIGN_EXAMINER";
    }


    // Forensic report recording.

    if (
        previous.reportCommitment !== current.reportCommitment &&
        current.reportCommitment !== null &&
        previous.custodian === current.custodian &&
        previous.pendingRecipient === current.pendingRecipient &&
        previous.assignedExaminer === current.assignedExaminer
    ) {

        return "RECORD_REPORT";
    }

    return "UNKNOWN";
}


// Convert evidence states into a chronological history.

export function buildEvidenceHistory(
    states: EvidenceState[]
): EvidenceHistoryEntry[] {

    const ordered = [...states].sort(
        (first, second) => {

            if (first.datum.version < second.datum.version) {
                return -1;
            }

            if (first.datum.version > second.datum.version) {
                return 1;
            }

            return 0;
        }
    );

    return ordered.map((state, index) => {

        const previousState =
            index === 0
                ? null
                : ordered[index - 1]!;

        return {

            transactionId:
                state.outputReference.transactionId,

            version: state.datum.version,

            eventType: classifyEvidenceTransition(
                previousState?.datum ?? null,
                state.datum
            ),

            state,

            previousState,
        };
    });
}


// Extract institution-level custody changes.

export function buildCustodyHistory(
    history: EvidenceHistoryEntry[]
): CustodyHistoryEntry[] {

    const custodyHistory: CustodyHistoryEntry[] = [];

    for (const entry of history) {

        if (entry.eventType === "REGISTER_EVIDENCE") {

            custodyHistory.push({

                transactionId: entry.transactionId,

                version: entry.version,

                eventType: entry.eventType,

                fromInstitutionId: null,

                toInstitutionId:
                    entry.state.custodianInstitutionId,
            });
        }

        if (
            entry.eventType === "INITIATE_TRANSFER" &&
            entry.state.pendingRecipientInstitutionId !== null
        ) {

            custodyHistory.push({

                transactionId: entry.transactionId,

                version: entry.version,

                eventType: entry.eventType,

                fromInstitutionId:
                    entry.state.custodianInstitutionId,

                toInstitutionId:
                    entry.state.pendingRecipientInstitutionId,
            });
        }

        if (
            entry.eventType === "ACCEPT_TRANSFER" &&
            entry.previousState !== null
        ) {

            custodyHistory.push({

                transactionId: entry.transactionId,

                version: entry.version,

                eventType: entry.eventType,

                fromInstitutionId:
                    entry.previousState.custodianInstitutionId,

                toInstitutionId:
                    entry.state.custodianInstitutionId,
            });
        }
    }

    return custodyHistory;
}


// Compare a supplied commitment with an on-chain commitment.

export function verifyCommitment(
    expected: string,
    observed: string | null
): CommitmentVerificationResult {

    assertCommitment(expected);

    if (observed !== null) {
        assertCommitment(observed);
    }

    return {

        verified:
            observed !== null &&
            expected.toLowerCase() === observed.toLowerCase(),

        expectedCommitment: expected.toLowerCase(),

        observedCommitment:
            observed?.toLowerCase() ?? null,
    };
}


// Check the completeness and consistency of observed states.

export function validateEvidenceHistory(
    history: EvidenceHistoryEntry[],
    currentState: EvidenceState
): EvidenceAuditCheck[] {

    const first = history[0];

    const last = history.at(-1);

    const continuousVersions =
        history.length > 0 &&
        history.every(
            (entry, index) =>
                entry.version === BigInt(index)
        );

    const consistentIdentity =
        history.length > 0 &&
        history.every(
            entry =>
                entry.state.assetUnit === currentState.assetUnit &&
                entry.state.datum.assetName ===
                    currentState.datum.assetName &&
                entry.state.datum.caseLinkCommitment ===
                    currentState.datum.caseLinkCommitment &&
                entry.state.datum.evidenceCommitment ===
                    currentState.datum.evidenceCommitment
        );

    const latestStateMatches =
        last !== undefined &&
        last.state.assetUnit === currentState.assetUnit &&
        last.version === currentState.datum.version &&
        last.state.outputReference.transactionId ===
            currentState.outputReference.transactionId &&
        last.state.outputReference.outputIndex ===
            currentState.outputReference.outputIndex;

    return [

        {
            name: "REGISTRATION_PRESENT",

            passed:
                first?.version === 0n &&
                first?.eventType === "REGISTER_EVIDENCE",

            description:
                "History begins with evidence registration.",
        },

        {
            name: "CONTINUOUS_VERSIONS",

            passed: continuousVersions,

            description:
                "Evidence state versions are sequential.",
        },

        {
            name: "IMMUTABLE_EVIDENCE_IDENTITY",

            passed: consistentIdentity,

            description:
                "Evidence identity and immutable commitments remain consistent.",
        },

        {
            name: "RECOGNIZED_TRANSITIONS",

            passed:
                history.length > 0 &&
                history.every(
                    entry => entry.eventType !== "UNKNOWN"
                ),

            description:
                "All observed state changes match recognized lifecycle transitions.",
        },

        {
            name: "CURRENT_STATE_MATCH",

            passed: latestStateMatches,

            description:
                "The final historical output matches the current evidence output.",
        },
    ];
}