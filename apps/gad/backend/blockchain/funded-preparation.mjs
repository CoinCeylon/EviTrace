import { isDeepStrictEqual } from "node:util";
import { createRequire } from "node:module";

import {
    assertTreasuryAddress
} from "@evitrace/blockchain-sdk";

import {
    prepareTreasuryFunding,
    referenceKey
} from "./treasury.mjs";

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const { Transaction } =
    requireFromSdk("@meshsdk/core-cst");

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function positiveInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}

export function createFundedPreparation({
    store,
    context,
    preparation,
    reservations,
    deployment,
    adapter,
    treasuryAddress,
    collateralRef,
    registryLockedLovelace,
    readCurrentSlot,
    validitySlots,
    minimumRemainingSlots
}) {
    requireThat(
        deployment?.network === "preprod" &&
        typeof store?.get === "function" &&
        typeof context?.resolve === "function" &&
        typeof preparation?.prepareGadOperation === "function" &&
        typeof reservations?.excludedRefs === "function" &&
        typeof adapter?.provider?.fetchAddressUTxOs === "function" &&
        typeof adapter?.createBuilder === "function" &&
        typeof readCurrentSlot === "function",
        "Trusted funded preparation dependencies required"
    );

    requireThat(
        positiveInteger(validitySlots) &&
        positiveInteger(minimumRemainingSlots) &&
        validitySlots > minimumRemainingSlots,
        "Invalid transaction lifetime policy"
    );

    requireThat(
        typeof registryLockedLovelace === "bigint" &&
        registryLockedLovelace > 0n,
        "Registry funding policy required"
    );

    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(gad, "GAD institution unavailable");

    const treasury = gad.institution.treasury;

    requireThat(
        typeof treasuryAddress === "string" &&
        treasuryAddress.startsWith("addr_test1"),
        "Testnet Treasury address required"
    );

    assertTreasuryAddress(treasuryAddress, treasury);

    const collateral = structuredClone(collateralRef);

    requireThat(
        referenceKey(collateral) !== referenceKey(gad.seed),
        "Registry seed cannot be collateral"
    );

    async function currentSlot() {
        const slot = await readCurrentSlot();

        requireThat(
            Number.isSafeInteger(slot) && slot >= 0,
            "Trusted ledger slot unavailable"
        );

        return slot;
    }

    function checkReferences(record, resolved) {
        const input = resolved.builderInput;

        function requireReference(purpose, expected) {
            const entries = record.reservationEntries.filter(
                entry => entry.purpose === purpose
            );

            requireThat(
                entries.length === 1 &&
                referenceKey(entries[0].reference) ===
                    referenceKey(expected),
                "Prepared state reference mismatch"
            );
        }

        requireReference("collateral", collateral);

        if (resolved.operationType === "INITIALIZE_REGISTRY") {
            requireReference("registry-seed", gad.seed);

        } else if (
            resolved.operationType === "REPLACE_SUPERVISOR"
        ) {
            requireReference(
                "registry-state",
                input.expectedRegistryRef
            );

        } else {
            requireReference(
                "evidence-state",
                input.expectedEvidenceRef
            );

            requireThat(
                record.referenceInputs.length === 1 &&
                referenceKey(record.referenceInputs[0]) ===
                    referenceKey(input.expectedRegistryRef),
                "Prepared Registry reference mismatch"
            );
        }

        requireThat(
            record.signerRoles.treasury === treasury,
            "Prepared Treasury identity mismatch"
        );
    }

    async function prepare(session, operationId) {
        const resolved =
            await context.resolve(session, operationId);

        requireThat(
            resolved.treasury === treasury,
            "Operation Treasury identity mismatch"
        );

        const record = await store.get(operationId);

        requireThat(
            record &&
            record.operationType === resolved.operationType &&
            record.subjectId === resolved.subjectId,
            "Operation context mismatch"
        );

        async function authorizePlan(candidate) {
            const slot = await currentSlot();

            const body = Transaction.fromCbor(
                candidate.unsignedTx
            ).body();

            const start = body.validityStartInterval();
            const expiry = body.ttl();

            requireThat(
                start != null &&
                expiry != null &&
                BigInt(start) <= BigInt(slot) &&
                BigInt(expiry) - BigInt(slot) >=
                    BigInt(minimumRemainingSlots),
                "Insufficient transaction validity remaining"
            );

            const latest =
                await context.resolve(session, operationId);

            requireThat(
                isDeepStrictEqual(latest, resolved),
                "Operation context changed during preparation"
            );

            checkReferences(candidate, latest);
        }

        function summary(prepared) {
            return {
                operationId: prepared.operationId,
                operationType: prepared.operationType,
                subjectId: prepared.subjectId,
                status: prepared.status,
                transactionId: prepared.expectedTxId
            };
        }

        // Do not rebuild or replace an already
        // prepared transaction during a retry.

        if (record.status === "AWAITING_SIGNATURES") {
            const existing =
                await preparation.prepareGadOperation(
                    operationId,
                    {
                        adapter,
                        builderInput: resolved.builderInput,
                        authorizePlan
                    }
                );

            return summary(existing);
        }

        requireThat(
            record.status === "DRAFT",
            "Operation is not a draft"
        );

        const excludedRefs = [
            ...await reservations.excludedRefs()
        ];

        // Protect the Registry initialization seed
        // from all other Treasury expenditure.

        if (
            resolved.operationType !==
            "INITIALIZE_REGISTRY"
        ) {
            excludedRefs.push(gad.seed);
        }

        const funding = await prepareTreasuryFunding(
            adapter.provider,
            {
                treasury,
                changeAddress: treasuryAddress,
                collateralRef: collateral,
                excludedRefs
            }
        );

        if (
            resolved.operationType ===
            "INITIALIZE_REGISTRY"
        ) {
            requireThat(
                funding.fundingUtxos.some(
                    item => referenceKey(item.input) ===
                        referenceKey(gad.seed)
                ),
                "Registry seed unavailable"
            );
        }

        const validFromSlot = await currentSlot();

        const validUntilSlot =
            validFromSlot + validitySlots;

        requireThat(
            Number.isSafeInteger(validUntilSlot),
            "Invalid transaction expiration"
        );

        const builderInput = {
            ...resolved.builderInput,
            funding
        };

        if (
            resolved.operationType ===
            "INITIALIZE_REGISTRY"
        ) {
            builderInput.lockedLovelace =
                registryLockedLovelace;
        }

        const prepared =
            await preparation.prepareGadOperation(
                operationId,
                {
                    adapter,
                    validFromSlot,
                    validUntilSlot,
                    builderInput,
                    authorizePlan
                }
            );

        return summary(prepared);
    }

    return Object.freeze({ prepare });
}

// Restrict this HTTP-facing service to Registry operations.
// Evidence operations require their own verified document policy.

export function createRegistryActions({
    store,
    requests,
    fundedPreparation
}) {
    const allowed = new Set([
        "INITIALIZE_REGISTRY",
        "REPLACE_SUPERVISOR"
    ]);

    requireThat(
        typeof store?.get === "function" &&
        typeof requests?.create === "function" &&
        typeof fundedPreparation?.prepare === "function",
        "Registry action dependencies required"
    );

    async function create(session, input) {
        requireThat(
            input &&
            allowed.has(input.operationType),
            "Registry operation required"
        );

        return requests.create(session, {
            operationId: input.operationId,
            operationType: input.operationType,
            subjectId: "GAD",
            targetKeyHash: input.targetKeyHash
        });
    }

    async function prepare(session, operationId) {
        const record = await store.get(operationId);

        requireThat(
            record &&
            record.subjectId === "GAD" &&
            allowed.has(record.operationType),
            "Registry operation unavailable"
        );

        return fundedPreparation.prepare(
            session,
            operationId
        );
    }

    return Object.freeze({ create, prepare });
}
