import { createRequire } from "node:module";
import { referenceKey } from "./treasury.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

export function readTransactionExpiry(unsignedTx) {
    const body =
        Transaction.fromCbor(unsignedTx).body();

    const ttl = body.ttl();

    requireThat(
        ttl !== undefined && ttl !== null,
        "Transaction has no expiration slot"
    );

    const expiry = Number(ttl);

    requireThat(
        Number.isSafeInteger(expiry) &&
        expiry > 0,
        "Invalid transaction expiration"
    );

    return expiry;
}

export function verifyExpiryObservation({
    record,
    expiry,
    selected,
    observation
}) {
    requireThat(
        observation &&
        observation.network === "preprod",
        "Incorrect recovery network"
    );

    requireThat(
        observation.stable === true &&
        typeof observation.blockHash === "string" &&
        /^[a-f0-9]{64}$/.test(
            observation.blockHash
        ),
        "Stable ledger checkpoint required"
    );

    requireThat(
        Number.isSafeInteger(observation.slot) &&
        observation.slot > expiry,
        "Transaction expiration not established"
    );

    requireThat(
        observation.transactionId ===
            record.expectedTxId,
        "Recovery transaction identity mismatch"
    );

    requireThat(
        observation.transactionStatus === "ABSENT",
        "Transaction outcome remains uncertain"
    );

    requireThat(
        Array.isArray(observation.unspentRefs),
        "Unspent input verification required"
    );

    const expected = selected.map(
        entry => referenceKey(entry.reference)
    ).sort();

    const actual = observation.unspentRefs
        .map(referenceKey)
        .sort();

    requireThat(
        JSON.stringify(expected) ===
            JSON.stringify(actual),
        "Original inputs are not verified unspent"
    );

    return {
        network: observation.network,
        blockHash: observation.blockHash,
        slot: observation.slot,
        expirySlot: expiry,
        transactionId: record.expectedTxId
    };
}
