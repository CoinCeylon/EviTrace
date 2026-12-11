import { createRequire } from "node:module";

import {
    getTransactionBodyHash
} from "@evitrace/blockchain-sdk";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function normalize(value) {
    return JSON.parse(JSON.stringify(
        value,
        (_, item) => {
            if (typeof item === "bigint") {
                return item.toString();
            }

            if (item instanceof Map) {
                return {
                    entries: [...item.entries()]
                };
            }

            if (item instanceof Set) {
                return [...item.values()];
            }

            return item;
        }
    ));
}

function slot(value) {
    return value == null
        ? null
        : value.toString();
}

export async function createTransactionReview(record) {
    if (
        record?.atomicPreparation !== true ||
        typeof record.unsignedTx !== "string" ||
        !/^(?:[a-fA-F0-9]{2})+$/.test(record.unsignedTx)
    ) {
        throw new Error(
            "Prepared transaction required"
        );
    }

    const transactionId =
        await getTransactionBodyHash(
            record.unsignedTx
        );

    if (transactionId !== record.expectedTxId) {
        throw new Error(
            "Transaction review identity mismatch"
        );
    }

    const body = Transaction
        .fromCbor(record.unsignedTx)
        .body();

    return normalize({
        transactionId,

        feeLovelace: body.fee().toString(),

        validity: {
            validFromSlot:
                slot(body.validityStartInterval()),

            validUntilSlot:
                slot(body.ttl())
        },

        // Actual decoded transaction body.
        transactionBody: body.toCore(),

        // Intended application state transition.
        // Not a confirmed blockchain result.
        previousState:
            record.previousState ?? null,

        expectedState:
            record.expectedState
    });
}
