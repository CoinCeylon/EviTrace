import type { UTxO } from "@meshsdk/core";

import {
    InstitutionKind,
    type CardanoDeploymentConfig,
} from "./types.js";

import type {
    EvidenceState,
    InstitutionRegistryState,
    TransactionStatus,
} from "./audit-types.js";

import {
    createCardanoProvider,
} from "./provider.js";

import {
    fromAssetUnit,
    toAssetUnit,
} from "./assets.js";

import {
    deserializeEvidenceDatum,
    deserializeSupervisorRegistryDatum,
} from "./deserialization.js";

import {
    assertHexLength,
} from "./validation.js";

import {
    assertStateUtxo,
    getUtxoReference,
} from "./transaction-utils.js";


// Query failures must not be confused with invalid evidence.

export class CardanoQueryError extends Error {

    constructor(
        public readonly kind:
            | "NOT_FOUND"
            | "INCONSISTENT"
            | "INCOMPLETE"
            | "UNAVAILABLE",

        message: string
    ) {

        super(message);

        this.name = "CardanoQueryError";
    }
}


// Blockfrost response structures.

interface BlockfrostAssetAddress {
    address: string;
    quantity: string;
}

interface BlockfrostAssetTransaction {
    tx_hash: string;
    block_height: number;
    tx_index: number;
    block_time: number;
}

interface BlockfrostOutput {
    address: string;
    amount: {
        unit: string;
        quantity: string;
    }[];
    output_index: number;
    inline_datum: string | null;
    data_hash: string | null;
    collateral?: boolean;
}

interface BlockfrostInput extends BlockfrostOutput {
    tx_hash: string;
    reference?: boolean;
}

interface BlockfrostTransactionUtxos {
    hash: string;
    inputs: BlockfrostInput[];
    outputs: BlockfrostOutput[];
}

interface BlockfrostTransaction {
    hash: string;
    block_height: number;
    block: string;
    block_time: number;
    valid_contract: boolean;
}

interface BlockfrostBlock {
    height: number;
}


// Public query client configuration.

export interface CardanoQueryOptions {

    projectId: string;

    deployment: CardanoDeploymentConfig;

    minimumConfirmations?: number;
}


// Read-only Cardano blockchain query client.

export class CardanoQueryClient {

    private readonly provider:
        ReturnType<typeof createCardanoProvider>;

    private readonly projectId: string;

    private readonly baseUrl =
        "https://cardano-preprod.blockfrost.io/api/v0";

    public readonly deployment: CardanoDeploymentConfig;

    private readonly minimumConfirmations: number;


    constructor(options: CardanoQueryOptions) {

        this.provider =
            createCardanoProvider(options.projectId);

        this.projectId = options.projectId;

        this.deployment = options.deployment;

        this.minimumConfirmations =
            options.minimumConfirmations ?? 1;

        if (this.deployment.network !== "preprod") {

            throw new Error(
                "A Cardano Preprod deployment is required"
            );
        }

        if (
            !Number.isSafeInteger(this.minimumConfirmations) ||
            this.minimumConfirmations < 1
        ) {

            throw new Error(
                "Minimum confirmations must be a positive integer"
            );
        }
    }


    // Authenticated, read-only Blockfrost request.

    private async request<T>(
        path: string
    ): Promise<T> {

        let response: Response;

        try {

            response = await fetch(
                `${this.baseUrl}${path}`,
                {
                    method: "GET",

                    headers: {
                        project_id: this.projectId,
                    },

                    signal: AbortSignal.timeout(30_000),
                }
            );

        } catch {

            throw new CardanoQueryError(
                "UNAVAILABLE",
                "Cardano provider request failed"
            );
        }

        if (response.status === 404) {

            throw new CardanoQueryError(
                "NOT_FOUND",
                "Requested blockchain resource was not found"
            );
        }

        if (!response.ok) {

            throw new CardanoQueryError(
                "UNAVAILABLE",
                `Cardano provider returned HTTP ${response.status}`
            );
        }

        try {

            return await response.json() as T;

        } catch {

            throw new CardanoQueryError(
                "UNAVAILABLE",
                "Invalid blockchain provider response"
            );
        }
    }


    // Retrieve every page of a Blockfrost collection.

    private async requestPages<T>(
        path: string
    ): Promise<T[]> {

        const result: T[] = [];

        const separator =
            path.includes("?") ? "&" : "?";

        for (let page = 1; page <= 1000; page++) {

            const items = await this.request<T[]>(
                `${path}${separator}count=100&page=${page}&order=asc`
            );

            if (!Array.isArray(items)) {

                throw new CardanoQueryError(
                    "UNAVAILABLE",
                    "Invalid paginated blockchain response"
                );
            }

            result.push(...items);

            if (items.length < 100) {
                return result;
            }
        }

        throw new CardanoQueryError(
            "INCOMPLETE",
            "Blockchain history exceeded the pagination limit"
        );
    }


    // Validate that an asset belongs to this deployment.

    private validateEvidenceAsset(assetUnit: string) {

        const assetId = fromAssetUnit(assetUnit);

        if (
            assetId.policyId !==
            this.deployment.evidence.policyId.toLowerCase()
        ) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Evidence NFT belongs to an unexpected policy"
            );
        }

        return assetId;
    }


    // Resolve an institution using its treasury key hash.

    private resolveInstitution(treasury: string) {

        const institution =
            this.deployment.institutions.find(
                item =>
                    item.institution.treasury.toLowerCase() ===
                    treasury.toLowerCase()
            );

        if (!institution) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Unknown institution treasury"
            );
        }

        return institution;
    }


    // Resolve the single live UTxO containing an NFT.

    private async fetchSingletonState(
        address: string,
        assetUnit: string
    ): Promise<UTxO> {

        const holders =
            await this.requestPages<BlockfrostAssetAddress>(
                `/assets/${assetUnit}/addresses`
            );

        if (holders.length === 0) {

            throw new CardanoQueryError(
                "NOT_FOUND",
                "No current NFT holder was found"
            );
        }

        if (
            holders.length !== 1 ||
            holders[0]!.address !== address ||
            holders[0]!.quantity !== "1"
        ) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "NFT ownership or quantity is inconsistent"
            );
        }

        let utxos: UTxO[];

        try {

            utxos = await this.provider.fetchAddressUTxOs(
                address,
                assetUnit
            );

        } catch {

            throw new CardanoQueryError(
                "UNAVAILABLE",
                "Unable to retrieve the current script UTxO"
            );
        }

        const matching = utxos.filter(
            utxo =>
                utxo.output.amount.some(
                    asset => asset.unit === assetUnit
                )
        );

        if (matching.length === 0) {

            throw new CardanoQueryError(
                "INCOMPLETE",
                "NFT holder exists but its UTxO was not retrieved"
            );
        }

        if (matching.length !== 1) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Expected exactly one evidence state UTxO"
            );
        }

        return matching[0]!;
    }


    // Decode and validate an evidence state UTxO.

    private decodeEvidenceState(
        assetUnit: string,
        utxo: UTxO
    ): EvidenceState {

        const assetId =
            this.validateEvidenceAsset(assetUnit);

        const unit = toAssetUnit(assetId);

        let datum;

        try {

            const state = assertStateUtxo(
                utxo,
                this.deployment.evidence.address,
                unit
            );

            datum = deserializeEvidenceDatum(
                state.inlineDatum
            );

        } catch {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Invalid evidence UTxO or inline datum"
            );
        }

        if (datum.assetName !== assetId.assetName) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Evidence datum asset identity does not match NFT"
            );
        }

        const custodian =
            this.resolveInstitution(datum.custodian);

        const recipient =
            datum.pendingRecipient === null
                ? null
                : this.resolveInstitution(
                    datum.pendingRecipient
                );

        if (
            datum.assignedExaminer !== null &&
            custodian.institution.kind !==
                InstitutionKind.GovernmentAnalyst
        ) {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Examiner assigned outside Government Analyst"
            );
        }

        return {

            assetId,

            assetUnit: unit,

            address: utxo.output.address,

            outputReference: getUtxoReference(utxo),

            datum,

            custodianInstitutionId: custodian.id,

            pendingRecipientInstitutionId:
                recipient?.id ?? null,
        };
    }


    // Q01: Retrieve current evidence state.

    async getEvidence(
        assetUnit: string
    ): Promise<EvidenceState> {

        const assetId =
            this.validateEvidenceAsset(assetUnit);

        const unit = toAssetUnit(assetId);

        const utxo = await this.fetchSingletonState(
            this.deployment.evidence.address,
            unit
        );

        return this.decodeEvidenceState(unit, utxo);
    }


    // Q02: Retrieve current evidence custodian.

    async getCurrentCustodian(assetUnit: string) {

        const evidence =
            await this.getEvidence(assetUnit);

        return {

            institutionId:
                evidence.custodianInstitutionId,

            treasury:
                evidence.datum.custodian,
        };
    }


    // Q03: Retrieve an outstanding custody transfer.

    async getPendingTransfer(assetUnit: string) {

        const evidence =
            await this.getEvidence(assetUnit);

        if (evidence.datum.pendingRecipient === null) {
            return null;
        }

        return {

            assetUnit: evidence.assetUnit,

            fromInstitutionId:
                evidence.custodianInstitutionId,

            toInstitutionId:
                evidence.pendingRecipientInstitutionId!,

            recipientTreasury:
                evidence.datum.pendingRecipient,

            transactionId:
                evidence.outputReference.transactionId,

            version: evidence.datum.version,
        };
    }


    // Q04: Retrieve an institution's current registry.

    async getInstitutionRegistry(
        institutionId: string
    ): Promise<InstitutionRegistryState> {

        const institution =
            this.deployment.institutions.find(
                item => item.id === institutionId
            );

        if (!institution) {

            throw new Error(
                `Unknown institution: ${institutionId}`
            );
        }

        const assetUnit = toAssetUnit({

            policyId:
                institution.institution.registryPolicyId,

            assetName:
                institution.institution.registryAssetName,
        });

        const utxo = await this.fetchSingletonState(
            institution.registry.address,
            assetUnit
        );

        let datum;

        try {

            const state = assertStateUtxo(
                utxo,
                institution.registry.address,
                assetUnit
            );

            datum = deserializeSupervisorRegistryDatum(
                state.inlineDatum
            );

        } catch {

            throw new CardanoQueryError(
                "INCONSISTENT",
                "Invalid supervisor registry state"
            );
        }

        return {

            institutionId,

            assetUnit,

            address: utxo.output.address,

            outputReference: getUtxoReference(utxo),

            datum,
        };
    }


    // Q05: Retrieve the currently registered supervisor.

    async getCurrentSupervisor(
        institutionId: string
    ) {

        const registry =
            await this.getInstitutionRegistry(
                institutionId
            );

        return {

            institutionId,

            supervisor:
                registry.datum.supervisor,

            version:
                registry.datum.version,
        };
    }


    // Q06: Retrieve transaction confirmation information.

    async getTransactionStatus(
        transactionId: string
    ): Promise<TransactionStatus> {

        assertHexLength(
            transactionId,
            32,
            "Transaction ID"
        );

        transactionId = transactionId.toLowerCase();

        try {

            const transaction =
                await this.request<BlockfrostTransaction>(
                    `/txs/${transactionId}`
                );

            if (transaction.hash !== transactionId) {

                throw new Error(
                    "Transaction identity mismatch"
                );
            }

            if (transaction.valid_contract === false) {

                return {
                    transactionId,
                    status: "FAILED",
                    confirmations: null,
                };
            }

            if (transaction.valid_contract !== true) {

                throw new Error(
                    "Transaction validity could not be established"
                );
            }

            const latest =
                await this.request<BlockfrostBlock>(
                    "/blocks/latest"
                );

            if (
                !Number.isSafeInteger(latest.height) ||
                !Number.isSafeInteger(
                    transaction.block_height
                ) ||
                latest.height < transaction.block_height
            ) {

                throw new Error(
                    "Invalid blockchain heights"
                );
            }

            const confirmations =
                latest.height -
                transaction.block_height + 1;

            return {

                transactionId,

                status:
                    confirmations >=
                    this.minimumConfirmations
                        ? "CONFIRMED"
                        : "PENDING",

                confirmations,
            };

        } catch (error) {

            return {

                transactionId,

                status:
                    error instanceof CardanoQueryError &&
                    error.kind === "NOT_FOUND"
                        ? "NOT_FOUND"
                        : "UNABLE_TO_VERIFY",

                confirmations: null,
            };
        }
    }


    // A01: Retrieve historical evidence states and validate
    // transaction-level input/output continuity.

    async getHistoricalEvidenceStates(
        assetUnit: string
    ): Promise<EvidenceState[]> {

        const assetId =
            this.validateEvidenceAsset(assetUnit);

        const unit = toAssetUnit(assetId);

        const transactions =
            await this.requestPages<BlockfrostAssetTransaction>(
                `/assets/${unit}/transactions`
            );

        if (transactions.length === 0) {

            throw new CardanoQueryError(
                "INCOMPLETE",
                "No evidence transaction history was found"
            );
        }

        transactions.sort(
            (first, second) =>
                first.block_height - second.block_height ||
                first.tx_index - second.tx_index
        );

        const states: EvidenceState[] = [];

        const processed = new Set<string>();

        for (const transaction of transactions) {

            const transactionId = transaction.tx_hash;

            assertHexLength(
                transactionId,
                32,
                "Historical transaction ID"
            );

            if (processed.has(transactionId)) {

                throw new CardanoQueryError(
                    "INCOMPLETE",
                    "Duplicate transaction in paginated history"
                );
            }

            processed.add(transactionId);

            const info =
                await this.request<BlockfrostTransaction>(
                    `/txs/${transactionId}`
                );

            if (info.valid_contract === false) {
                continue;
            }

            if (info.valid_contract !== true) {

                throw new CardanoQueryError(
                    "UNAVAILABLE",
                    "Transaction validity could not be established"
                );
            }

            const details =
                await this.request<BlockfrostTransactionUtxos>(
                    `/txs/${transactionId}/utxos`
                );

            if (details.hash !== transactionId) {

                throw new CardanoQueryError(
                    "INCONSISTENT",
                    "Historical transaction identity mismatch"
                );
            }

            const inputs = details.inputs.filter(
                input =>
                    !input.reference &&
                    !input.collateral &&
                    input.amount.some(
                        asset => asset.unit === unit
                    )
            );

            const outputs = details.outputs.filter(
                output =>
                    !output.collateral &&
                    output.amount.some(
                        asset => asset.unit === unit
                    )
            );

            // Ignore transactions that only reference the NFT.

            if (
                inputs.length === 0 &&
                outputs.length === 0
            ) {
                continue;
            }

            if (outputs.length !== 1) {

                throw new CardanoQueryError(
                    "INCONSISTENT",
                    "Historical transaction did not preserve a single NFT output"
                );
            }

            const output = outputs[0]!;

            if (!output.inline_datum) {

                throw new CardanoQueryError(
                    "INCONSISTENT",
                    "Historical evidence output has no inline datum"
                );
            }

            const previous = states.at(-1);

            if (previous === undefined) {

                if (inputs.length !== 0) {

                    throw new CardanoQueryError(
                        "INCOMPLETE",
                        "Evidence minting history is missing"
                    );
                }

            } else {

                if (
                    inputs.length !== 1 ||
                    inputs[0]!.tx_hash !==
                        previous.outputReference.transactionId ||
                    inputs[0]!.output_index !==
                        previous.outputReference.outputIndex
                ) {

                    throw new CardanoQueryError(
                        "INCOMPLETE",
                        "Historical evidence UTxO continuity could not be established"
                    );
                }
            }

            const utxo: UTxO = {

                input: {

                    txHash: transactionId,

                    outputIndex: output.output_index,
                },

                output: {

                    address: output.address,

                    amount: output.amount,

                    plutusData: output.inline_datum,
                },
            };

            const state =
                this.decodeEvidenceState(unit, utxo);

            const expectedVersion =
                previous === undefined
                    ? 0n
                    : previous.datum.version + 1n;

            if (state.datum.version !== expectedVersion) {

                throw new CardanoQueryError(
                    "INCOMPLETE",
                    "Evidence state versions are not continuous"
                );
            }

            if (
                previous !== undefined &&
                state.datum.eventCommitment ===
                    previous.datum.eventCommitment
            ) {

                throw new CardanoQueryError(
                    "INCONSISTENT",
                    "Historical event commitment was not updated"
                );
            }

            states.push(state);
        }

        if (states.length === 0) {

            throw new CardanoQueryError(
                "INCOMPLETE",
                "No valid historical evidence states were retrieved"
            );
        }

        return states;
    }
}