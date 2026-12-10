import {
    createCardanoProvider,
    createTransactionBuilder
} from "@evitrace/blockchain-sdk";

const defaultSdk = {
    createCardanoProvider,
    createTransactionBuilder
};

export function createCardanoAdapter(
    {
        projectId = process.env.BLOCKFROST_PROJECT_ID,
        evaluator = "blockfrost"
    } = {},
    sdk = defaultSdk
) {
    if (
        typeof projectId !== "string" ||
        !projectId.trim()
    ) {
        throw new Error("Missing Blockfrost project ID");
    }

    if (!["blockfrost", "scalus"].includes(evaluator)) {
        throw new Error("Unsupported transaction evaluator");
    }

    const credential = projectId.trim();

    const provider = sdk.createCardanoProvider(credential);

    function createBuilder() {
        return sdk.createTransactionBuilder(
            credential,
            { evaluator }
        );
    }

    return Object.freeze({
        provider,
        createBuilder,
        evaluator
    });
}
