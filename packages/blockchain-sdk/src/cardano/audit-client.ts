import {
    CardanoQueryClient,
    CardanoQueryError,
    type CardanoQueryOptions,
} from "./queries.js";

import {
    buildEvidenceHistory,
    buildCustodyHistory,
    validateEvidenceHistory,
    verifyCommitment,
} from "./audit.js";

import {
    assertHexLength,
} from "./validation.js";

import type {
    EvidenceState,
    EvidenceHistoryEntry,
    CustodyHistoryEntry,
    EvidenceAuditResult,
    EvidenceAuditStatus,
    EvidenceAuditCheck,
    CommitmentVerificationResult,
} from "./audit-types.js";


export interface EventCommitmentVerificationInput {

    assetUnit: string;

    transactionId: string;

    eventCommitment: string;
}


export interface ReportCommitmentVerificationInput {

    assetUnit: string;

    reportCommitment: string;
}


export interface EvidenceIntegrityVerificationInput {

    assetUnit: string;

    evidenceCommitment: string;
}


export class CardanoAuditClient
    extends CardanoQueryClient {


    constructor(options: CardanoQueryOptions) {

        super(options);
    }


    // Retrieve complete observable evidence history.

    async getEvidenceHistory(
        assetUnit: string
    ): Promise<EvidenceHistoryEntry[]> {

        const states =
            await this.getHistoricalEvidenceStates(
                assetUnit
            );

        return buildEvidenceHistory(states);
    }


    // Retrieve institution-level custody history.

    async getCustodyHistory(
        assetUnit: string
    ): Promise<CustodyHistoryEntry[]> {

        const history =
            await this.getEvidenceHistory(assetUnit);

        return buildCustodyHistory(history);
    }


    // Compare a supplied evidence commitment with the
    // currently registered blockchain commitment.

    async verifyEvidenceIntegrity(
        input: EvidenceIntegrityVerificationInput
    ): Promise<CommitmentVerificationResult> {

        const evidence =
            await this.getEvidence(input.assetUnit);

        return verifyCommitment(

            input.evidenceCommitment,

            evidence.datum.evidenceCommitment
        );
    }


    // Verify an event commitment against a specific
    // historical evidence transaction.

    async verifyEventCommitment(
        input: EventCommitmentVerificationInput
    ): Promise<CommitmentVerificationResult> {

        assertHexLength(
            input.transactionId,
            32,
            "Transaction ID"
        );

        const history =
            await this.getEvidenceHistory(
                input.assetUnit
            );

        const transactionId =
            input.transactionId.toLowerCase();

        const entry = history.find(
            item =>
                item.transactionId === transactionId
        );

        if (!entry) {

            throw new CardanoQueryError(
                "NOT_FOUND",
                "Transaction was not found in evidence history"
            );
        }

        return verifyCommitment(

            input.eventCommitment,

            entry.state.datum.eventCommitment
        );
    }


    // Verify the currently recorded forensic report commitment.

    async verifyReportCommitment(
        input: ReportCommitmentVerificationInput
    ): Promise<CommitmentVerificationResult> {

        const evidence =
            await this.getEvidence(input.assetUnit);

        return verifyCommitment(

            input.reportCommitment,

            evidence.datum.reportCommitment
        );
    }


    // Consolidated on-chain evidence audit.

    async auditEvidence(
        assetUnit: string
    ): Promise<EvidenceAuditResult> {

        const auditedAt =
            new Date().toISOString();

        let currentState: EvidenceState | null = null;

        let history: EvidenceHistoryEntry[] = [];

        let custodyHistory: CustodyHistoryEntry[] = [];

        const checks: EvidenceAuditCheck[] = [];

        let status: EvidenceAuditStatus;


        try {

            // 1. Retrieve the current script state.

            currentState =
                await this.getEvidence(assetUnit);

            checks.push({

                name: "CURRENT_EVIDENCE_STATE",

                passed: true,

                description:
                    "Current evidence NFT and datum were retrieved and validated.",
            });


            // 2. Retrieve historical script states.

            history =
                await this.getEvidenceHistory(
                    assetUnit
                );

            custodyHistory =
                buildCustodyHistory(history);

            checks.push({

                name: "HISTORICAL_UTXO_CONTINUITY",

                passed: true,

                description:
                    "Historical evidence transactions consume and recreate the expected evidence UTxO.",
            });


            // 3. Validate the observed state sequence.

            checks.push(
                ...validateEvidenceHistory(
                    history,
                    currentState
                )
            );


            // 4. Verify confirmation status.

            const transaction =
                await this.getTransactionStatus(
                    currentState.outputReference.transactionId
                );

            checks.push({

                name: "LATEST_TRANSACTION_CONFIRMED",

                passed:
                    transaction.status === "CONFIRMED",

                description:
                    `Latest transaction status: ${transaction.status}.`,
            });


            // 5. Re-read the current state to detect changes
            // that occurred while retrieving history.

            const latest =
                await this.getEvidence(assetUnit);

            const stable =
                latest.outputReference.transactionId ===
                    currentState.outputReference.transactionId &&
                latest.outputReference.outputIndex ===
                    currentState.outputReference.outputIndex;

            checks.push({

                name: "STABLE_CURRENT_STATE",

                passed: stable,

                description:
                    "Evidence state remained unchanged during the audit.",
            });


            // 6. Classify the audit result.

            const inconsistent = checks.some(
                check =>
                    !check.passed &&
                    (
                        check.name ===
                            "IMMUTABLE_EVIDENCE_IDENTITY" ||
                        check.name ===
                            "RECOGNIZED_TRANSITIONS"
                    )
            );

            if (!stable) {

                status = "INCOMPLETE";

            } else if (inconsistent) {

                status = "INCONSISTENT";

            } else if (
                transaction.status ===
                    "UNABLE_TO_VERIFY"
            ) {

                status = "UNABLE_TO_VERIFY";

            } else if (
                transaction.status === "FAILED"
            ) {

                status = "INCONSISTENT";

            } else if (
                checks.some(check => !check.passed)
            ) {

                status = "INCOMPLETE";

            } else {

                status = "VERIFIED";
            }

        } catch (error) {

            if (error instanceof CardanoQueryError) {

                switch (error.kind) {

                    case "INCONSISTENT":
                        status = "INCONSISTENT";
                        break;

                    case "NOT_FOUND":
                    case "INCOMPLETE":
                        status = "INCOMPLETE";
                        break;

                    default:
                        status = "UNABLE_TO_VERIFY";
                }

                checks.push({

                    name: "BLOCKCHAIN_QUERY",

                    passed: false,

                    description: error.message,
                });

            } else {

                status = "UNABLE_TO_VERIFY";

                checks.push({

                    name: "BLOCKCHAIN_QUERY",

                    passed: false,

                    description:
                        "The blockchain audit could not be completed.",
                });
            }
        }


        return {

            assetUnit: assetUnit.toLowerCase(),

            status,

            currentState,

            history,

            custodyHistory,

            checks,

            auditedAt,
        };
    }
}


// Public factory function.

export function createCardanoAuditClient(
    options: CardanoQueryOptions
): CardanoAuditClient {

    return new CardanoAuditClient(options);
}