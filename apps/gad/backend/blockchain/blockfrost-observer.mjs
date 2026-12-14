const BASE_URL =
    "https://cardano-preprod.blockfrost.io/api/v0";

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

function validHash(value) {
    return (
        typeof value === "string" &&
        /^[a-f0-9]{64}$/.test(value)
    );
}

function nonNegativeInteger(value) {
    return (
        Number.isSafeInteger(value) &&
        value >= 0
    );
}

export function createBlockfrostObserver({
    projectId = process.env.BLOCKFROST_PROJECT_ID,
    fetchImpl = globalThis.fetch,
    timeoutMs = 15000
} = {}) {

    requireThat(
        typeof projectId === "string" &&
        /^preprod[a-zA-Z0-9]+$/.test(projectId),
        "Preprod Blockfrost project ID required"
    );

    requireThat(
        typeof fetchImpl === "function",
        "HTTP client unavailable"
    );

    requireThat(
        Number.isSafeInteger(timeoutMs) &&
        timeoutMs > 0 &&
        timeoutMs <= 60000,
        "Invalid request timeout"
    );

    async function request(
        endpoint,
        { allowNotFound = false } = {}
    ) {
        let response;

        try {
            response = await fetchImpl(
                BASE_URL + endpoint,
                {
                    method: "GET",

                    headers: {
                        project_id: projectId,
                        Accept: "application/json"
                    },

                    redirect: "error",

                    signal:
                        AbortSignal.timeout(timeoutMs)
                }
            );
        } catch {
            throw new Error(
                "Blockfrost network request failed"
            );
        }

        if (
            response.status === 404 &&
            allowNotFound
        ) {
            return null;
        }

        requireThat(
            response.ok,
            `Blockfrost HTTP ${response.status}`
        );

        try {
            return await response.json();
        } catch {
            throw new Error(
                "Invalid Blockfrost JSON response"
            );
        }
    }

    function validateTransaction(tx, transactionId) {
        requireThat(
            tx &&
            tx.hash === transactionId &&
            validHash(tx.block) &&
            nonNegativeInteger(tx.block_height),
            "Unexpected transaction identity"
        );

        requireThat(
            typeof tx.valid_contract === "boolean",
            "Missing contract execution result"
        );
    }

    function convertOutputs(result, transactionId) {
        requireThat(
            result &&
            result.hash === transactionId &&
            Array.isArray(result.outputs),
            "Unexpected transaction outputs"
        );

        const seen = new Set();
        const outputs = [];

        for (const item of result.outputs) {
            requireThat(
                nonNegativeInteger(item.output_index) &&
                typeof item.collateral === "boolean",
                "Invalid transaction output"
            );

            requireThat(
                !seen.has(item.output_index),
                "Duplicate transaction output"
            );

            seen.add(item.output_index);

            // Collateral-return outputs are not
            // normal successful state outputs.

            if (item.collateral) {
                continue;
            }

            requireThat(
                typeof item.address === "string" &&
                item.address.startsWith("addr_test1") &&
                Array.isArray(item.amount) &&
                item.amount.length > 0,
                "Invalid transaction output"
            );

            for (const asset of item.amount) {
                requireThat(
                    typeof asset.unit === "string" &&
                    typeof asset.quantity === "string" &&
                    /^[0-9]+$/.test(asset.quantity),
                    "Invalid output asset"
                );
            }

            requireThat(
                item.inline_datum === null ||
                (
                    typeof item.inline_datum === "string" &&
                    /^(?:[a-f0-9]{2})+$/.test(
                        item.inline_datum
                    )
                ),
                "Invalid inline datum"
            );

            outputs.push({
                input: {
                    txHash: transactionId,
                    outputIndex: item.output_index
                },

                output: {
                    address: item.address,

                    amount: item.amount.map(asset => ({
                        unit: asset.unit,
                        quantity: asset.quantity
                    })),

                    ...(item.inline_datum !== null
                        ? {
                            plutusData: item.inline_datum
                        }
                        : {})
                }
            });
        }

        return outputs;
    }

    async function observeTransaction(transactionId) {
        requireThat(
            validHash(transactionId),
            "Invalid transaction ID"
        );

        const tx = await request(
            `/txs/${transactionId}`,
            { allowNotFound: true }
        );

        // Not observed does not mean rejected.

        if (tx === null) {
            return null;
        }

        validateTransaction(tx, transactionId);

        const result = await request(
            `/txs/${transactionId}/utxos`
        );

        const outputs =
            convertOutputs(result, transactionId);

        // Look up the block by HEIGHT to check that
        // its hash still matches the observed transaction.

        const block = await request(
            `/blocks/${tx.block_height}`
        );

        requireThat(
            block &&
            block.hash === tx.block &&
            block.height === tx.block_height &&
            nonNegativeInteger(block.confirmations),
            "Containing block changed or unavailable"
        );

        // Recheck transaction inclusion after
        // the other network requests.

        const latest = await request(
            `/txs/${transactionId}`
        );

        validateTransaction(
            latest,
            transactionId
        );

        requireThat(
            latest.block === tx.block &&
            latest.block_height === tx.block_height &&
            latest.valid_contract === tx.valid_contract,
            "Transaction observation changed"
        );

        return {
            transactionId,
            blockHash: block.hash,
            blockHeight: block.height,

            // Use the provider's actual confirmation
            // count without adding an assumed offset.
            confirmations: block.confirmations,

            validContract: tx.valid_contract,
            outputs
        };
    }

    return Object.freeze({
        observeTransaction
    });
}
