import { createRequire } from "node:module";
import { referenceKey } from "./treasury.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

export function inspectTransactionInputs(unsignedTx) {
    const body =
        Transaction.fromCbor(unsignedTx).body();

    function references(set) {
        if (!set) return [];

        return Array.from(set.values(), input => {
            const reference = {
                txHash: input.transactionId(),
                outputIndex: Number(input.index())
            };

            referenceKey(reference);

            return reference;
        });
    }

    return {
        spending: references(body.inputs()),
        collateral: references(body.collateral()),
        referenceInputs:
            references(body.referenceInputs())
    };
}

export function selectActualReservations(plan) {
    const actual =
        inspectTransactionInputs(plan.unsignedTx);

    requireThat(
        actual.spending.length > 0,
        "Transaction has no spending inputs"
    );

    requireThat(
        actual.collateral.length === 1,
        "Exactly one collateral input required"
    );

    requireThat(
        Array.isArray(plan.reservationEntries) &&
        plan.reservationEntries.length > 0 &&
        plan.reservationEntries.length <= 100,
        "Invalid reservation plan"
    );

    const candidates = new Map();

    const purposes = new Set([
        "funding",
        "collateral",
        "registry-seed",
        "registry-state",
        "evidence-state"
    ]);

    for (const entry of plan.reservationEntries) {
        const key = referenceKey(entry.reference);

        requireThat(
            purposes.has(entry.purpose),
            "Invalid reservation purpose"
        );

        requireThat(
            !candidates.has(key),
            "Duplicate reservation candidate"
        );

        candidates.set(key, entry);
    }

    const selected = [];
    const used = new Set();

    function select(reference, collateral) {
        const key = referenceKey(reference);

        requireThat(
            !used.has(key),
            "Overlapping transaction inputs"
        );

        const candidate = candidates.get(key);

        requireThat(
            candidate,
            "Unexpected transaction input"
        );

        requireThat(
            collateral
                ? candidate.purpose === "collateral"
                : candidate.purpose !== "collateral",
            "Incorrect input purpose"
        );

        used.add(key);

        selected.push({
            reference,
            purpose: candidate.purpose
        });
    }

    for (const input of actual.spending) {
        select(input, false);
    }

    for (const input of actual.collateral) {
        select(input, true);
    }

    for (const [key, candidate] of candidates) {
        // Ordinary funding candidates may remain unused.
        // All other planned inputs must be present.

        if (candidate.purpose !== "funding") {
            requireThat(
                used.has(key),
                "Required transaction input missing"
            );
        }
    }

    const referenceKeys =
        actual.referenceInputs.map(referenceKey);

    requireThat(
        new Set(referenceKeys).size ===
            referenceKeys.length,
        "Duplicate reference input"
    );

    for (const key of referenceKeys) {
        requireThat(
            !used.has(key),
            "Reference input overlaps spending or collateral"
        );
    }

    const registryOperation = [
        "INITIALIZE_REGISTRY",
        "REPLACE_SUPERVISOR"
    ].includes(plan.operationType);

    const requiredPurpose =
        plan.operationType === "INITIALIZE_REGISTRY"
            ? "registry-seed"
            : plan.operationType === "REPLACE_SUPERVISOR"
                ? "registry-state"
                : "evidence-state";

    for (const entry of selected) {
        requireThat(
            [
                "funding",
                "collateral",
                requiredPurpose
            ].includes(entry.purpose),
            "Input purpose incompatible with operation"
        );
    }

    requireThat(
        selected.filter(
            entry => entry.purpose === requiredPurpose
        ).length === 1,
        "Required state or seed input missing"
    );

    if (registryOperation) {
        requireThat(
            referenceKeys.length === 0,
            "Unexpected Registry reference inputs"
        );
    } else {
        requireThat(
            referenceKeys.length === 1 &&
            referenceKeys[0] ===
                referenceKey(plan.registryReference),
            "Unexpected Supervisor Registry reference"
        );

        requireThat(
            selected.some(
                entry => entry.purpose === "funding"
            ),
            "Treasury funding input missing"
        );
    }

    return {
        selected,
        referenceInputs: actual.referenceInputs
    };
}
