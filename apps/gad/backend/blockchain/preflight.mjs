import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";

import {
    assertTreasuryAddress,
    fromAssetUnit
} from "@evitrace/blockchain-sdk";

import {
    fetchRegistryState,
    fetchEvidenceState
} from "./state.mjs";

import {
    referenceKey,
    isAdaOnly
} from "./treasury.mjs";

import {
    selectActualReservations
} from "./transaction-inputs.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function normalize(value) {
    return JSON.parse(JSON.stringify(
        value,
        (_, item) =>
            typeof item === "bigint"
                ? item.toString()
                : item
    ));
}

function slotNumber(value) {
    requireThat(
        typeof value === "bigint" ||
        Number.isSafeInteger(value),
        "Invalid slot number"
    );

    const slot = BigInt(value);

    requireThat(slot >= 0n, "Invalid slot number");

    return slot;
}

export function verifyValidityInterval(
    unsignedTx,
    currentSlot,
    minimumRemainingSlots = 20
) {
    const body =
        Transaction.fromCbor(unsignedTx).body();

    const now = slotNumber(currentSlot);

    const remaining =
        slotNumber(minimumRemainingSlots);

    const start = body.validityStartInterval();
    const end = body.ttl();

    requireThat(
        end !== undefined && end !== null,
        "Transaction has no expiration slot"
    );

    if (start !== undefined && start !== null) {
        requireThat(
            now >= slotNumber(start),
            "Transaction validity has not started"
        );
    }

    const expiry = slotNumber(end);

    requireThat(
        expiry > now,
        "Transaction expired"
    );

    requireThat(
        expiry - now >= remaining,
        "Insufficient remaining validity"
    );

    return true;
}

export function createGadPreflight({
    provider,
    deployment,
    reservations,
    treasuryAddress,
    readCurrentSlot,
    checkSignerAuthorization,
    checkApplicationOperation,
    minimumRemainingSlots = 20
}) {
    requireThat(
        typeof provider?.fetchAddressUTxOs === "function" &&
        typeof reservations?.list === "function" &&
        typeof readCurrentSlot === "function" &&
        typeof checkSignerAuthorization === "function" &&
        typeof checkApplicationOperation === "function",
        "Trusted preflight dependencies required"
    );

    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(gad, "GAD institution unavailable");

    const treasury = gad.institution.treasury;

    assertTreasuryAddress(treasuryAddress, treasury);

    async function preflight(record) {
        requireThat(
            record.status === "READY_FOR_SUBMISSION" &&
            record.atomicPreparation === true,
            "Atomically prepared signed transaction required"
        );

        const actual = selectActualReservations({
            ...record,
            registryReference:
                record.referenceInputs[0]
        });

        function reservationKey(entry) {
            return referenceKey(entry.reference) +
                ":" + entry.purpose;
        }

        const expectedReservations =
            actual.selected.map(reservationKey).sort();

        const storedReservations =
            (await reservations.list())
                .filter(row =>
                    row.operationId === record.operationId
                )
                .map(row =>
                    referenceKey(row) + ":" + row.purpose
                )
                .sort();

        requireThat(
            isDeepStrictEqual(
                expectedReservations,
                storedReservations
            ),
            "Transaction reservations do not match"
        );

        // Retrieve CURRENT unspent Treasury outputs.
        // Historical transaction outputs are insufficient.

        const currentFunding =
            await provider.fetchAddressUTxOs(
                treasuryAddress
            );

        requireThat(
            Array.isArray(currentFunding),
            "Invalid Treasury provider response"
        );

        const available = new Map();

        for (const utxo of currentFunding) {
            const key = referenceKey(utxo.input);

            requireThat(
                !available.has(key),
                "Duplicate Treasury UTxO"
            );

            available.set(key, utxo);
        }

        for (const entry of actual.selected) {
            if (![
                "funding",
                "collateral",
                "registry-seed"
            ].includes(entry.purpose)) {
                continue;
            }

            const utxo = available.get(
                referenceKey(entry.reference)
            );

            requireThat(
                utxo &&
                utxo.output.address === treasuryAddress &&
                isAdaOnly(utxo),
                "Treasury input no longer available"
            );
        }

        const roles = record.signerRoles;

        requireThat(
            roles.treasury === treasury,
            "Incorrect institutional Treasury"
        );

        const registryOperation = [
            "INITIALIZE_REGISTRY",
            "REPLACE_SUPERVISOR"
        ].includes(record.operationType);

        if (registryOperation) {
            requireThat(
                roles.administrator === gad.administrator,
                "Incorrect institutional Administrator"
            );

            requireThat(
                record.expectedState.address ===
                    gad.registry.address &&
                record.expectedState.assetUnit ===
                    gad.registry.registryAssetUnit,
                "Incorrect Registry identity"
            );
        }

        if (
            record.operationType ===
            "INITIALIZE_REGISTRY"
        ) {
            const seed = actual.selected.find(
                item => item.purpose === "registry-seed"
            );

            requireThat(
                referenceKey(seed.reference) ===
                    referenceKey(gad.seed),
                "Incorrect Registry seed"
            );

            const existing =
                await provider.fetchAddressUTxOs(
                    gad.registry.address,
                    gad.registry.registryAssetUnit
                );

            requireThat(
                Array.isArray(existing) &&
                existing.length === 0,
                "Registry already exists or is unavailable"
            );

        } else {
            const registry = await fetchRegistryState(
                provider,
                deployment
            );

            if (
                record.operationType ===
                "REPLACE_SUPERVISOR"
            ) {
                const state = actual.selected.find(
                    item =>
                        item.purpose === "registry-state"
                );

                requireThat(
                    referenceKey(registry.utxo.input) ===
                        referenceKey(state.reference),
                    "Registry state changed"
                );

                requireThat(
                    isDeepStrictEqual(
                        normalize(registry.datum),
                        normalize(record.previousState)
                    ),
                    "Registry datum changed"
                );

            } else {
                requireThat(
                    referenceKey(registry.utxo.input) ===
                        referenceKey(record.referenceInputs[0]),
                    "Registry state changed"
                );

                requireThat(
                    registry.datum.supervisor ===
                        roles.supervisor,
                    "Authorized Supervisor changed"
                );

                requireThat(
                    record.expectedState.address ===
                        deployment.evidence.address,
                    "Incorrect Evidence contract address"
                );

                const evidence = await fetchEvidenceState(
                    provider,
                    deployment,
                    fromAssetUnit(
                        record.expectedState.assetUnit
                    )
                );

                const state = actual.selected.find(
                    item =>
                        item.purpose === "evidence-state"
                );

                requireThat(
                    referenceKey(evidence.utxo.input) ===
                        referenceKey(state.reference),
                    "Evidence state changed"
                );

                requireThat(
                    isDeepStrictEqual(
                        normalize(evidence.datum),
                        normalize(record.previousState)
                    ),
                    "Evidence datum changed"
                );
            }
        }

        const requiredRoles = registryOperation
            ? [
                ["admin", roles.administrator],
                ["treasurer", roles.treasury]
            ]
            : [
                [
                    record.operationType === "RECORD_REPORT"
                        ? "examiner"
                        : "officer",
                    roles.initiator
                ],
                ["supervisor", roles.supervisor],
                ["treasurer", roles.treasury]
            ];

        requireThat(
            isDeepStrictEqual(
                requiredRoles.map(item => item[1]).sort(),
                [...record.requiredSigners].sort()
            ),
            "Stored signer roles do not match"
        );

        for (const [role, paymentKeyHash] of requiredRoles) {
            requireThat(
                await checkSignerAuthorization({
                    role,
                    paymentKeyHash,
                    operationId: record.operationId
                }) === true,
                "Signer authorization revoked"
            );
        }

        requireThat(
            await checkApplicationOperation(
                structuredClone(record)
            ) === true,
            "Application operation no longer authorized"
        );

        // Check expiry after network and authorization checks.

        verifyValidityInterval(
            record.unsignedTx,
            await readCurrentSlot(),
            minimumRemainingSlots
        );

        return true;
    }

    return preflight;
}
