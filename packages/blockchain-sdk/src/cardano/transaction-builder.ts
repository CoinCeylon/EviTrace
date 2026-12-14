import { MeshTxBuilder } from "@meshsdk/core";

import {
    OfflineEvaluatorScalus,
} from "@meshsdk/core-cst";

import {
    createCardanoProvider,
} from "./provider.js";

import {
    createTreasuryAwareCoinSelector,
} from "./coin-selector.js";

// Supported transaction evaluation strategies.
export interface TransactionBuilderOptions {

    evaluator?: "blockfrost" | "scalus";
}

// Create a Treasury-aware Cardano transaction builder.
export function createTransactionBuilder(
    projectId: string,
    options: TransactionBuilderOptions = {}
): MeshTxBuilder {

    const provider = createCardanoProvider(projectId);

    const evaluationMode =
        options.evaluator ?? "blockfrost";

    if (
        evaluationMode !== "blockfrost" &&
        evaluationMode !== "scalus"
    ) {
        throw new Error(
            "Unsupported transaction evaluator"
        );
    }

    const evaluator =
        evaluationMode === "scalus"
            ? new OfflineEvaluatorScalus(
                provider,
                "preprod"
            )
            : provider;

    const builder = new MeshTxBuilder({
        fetcher: provider,
        submitter: provider,
        evaluator,
    });

    // Correct temporary change addresses before
    // evaluating Treasury-funded transactions.
    builder.selector = createTreasuryAwareCoinSelector(
        builder.selector
    );

    return builder;
}
