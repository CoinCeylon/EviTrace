import { createRequire } from "node:module";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function validSlot(value) {
    return (
        Number.isSafeInteger(value) &&
        value >= 0
    );
}

export async function buildBoundedOperation({
    adapter,
    validFromSlot,
    validUntilSlot,
    build
} = {}) {
    requireThat(
        typeof adapter?.createBuilder === "function" &&
        typeof build === "function",
        "Transaction builder dependencies required"
    );

    requireThat(
        validSlot(validFromSlot) &&
        validSlot(validUntilSlot) &&
        validUntilSlot > validFromSlot,
        "Invalid transaction validity interval"
    );

    let created = false;

    const scopedAdapter = Object.freeze({
        ...adapter,

        createBuilder(...args) {
            requireThat(
                !created,
                "Operation builder already created"
            );

            const builder =
                adapter.createBuilder(...args);

            requireThat(
                typeof builder.invalidBefore === "function" &&
                typeof builder.invalidHereafter === "function",
                "Builder validity configuration unavailable"
            );

            builder.invalidBefore(validFromSlot);
            builder.invalidHereafter(validUntilSlot);

            created = true;

            return builder;
        }
    });

    // The existing GAD operation calls the official SDK
    // using our validity-configured builder.

    const result = await build(scopedAdapter);

    requireThat(
        created,
        "Operation did not use configured builder"
    );

    requireThat(
        typeof result?.unsignedTx === "string",
        "Unsigned transaction unavailable"
    );

    // Independently verify the actual CBOR.
    // Never modify the completed transaction body.

    const body =
        Transaction.fromCbor(
            result.unsignedTx
        ).body();

    const start = body.validityStartInterval();
    const expiry = body.ttl();

    requireThat(
        start !== undefined &&
        start !== null &&
        expiry !== undefined &&
        expiry !== null,
        "Completed transaction has no validity interval"
    );

    requireThat(
        BigInt(start) === BigInt(validFromSlot) &&
        BigInt(expiry) === BigInt(validUntilSlot),
        "Completed transaction validity mismatch"
    );

    return {
        ...result,

        validity: {
            validFromSlot,
            validUntilSlot
        }
    };
}
