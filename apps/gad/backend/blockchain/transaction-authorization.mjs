import { referenceKey } from "./treasury.mjs";

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

export function createTransactionAuthorization({
    store,
    walletAuthorization,
    readRegistry,
    checkWitnessPolicy
}) {
    requireThat(
        typeof store?.get === "function" &&
        typeof store?.addWitness === "function" &&
        typeof walletAuthorization?.requireVerified === "function" &&
        typeof readRegistry === "function",
        "Transaction authorization dependencies required"
    );

    async function authorize(record, grant) {
        requireThat(
            record.atomicPreparation === true,
            "Atomically prepared transaction required"
        );

        const roles = record.signerRoles;

        const registryOperation = [
            "INITIALIZE_REGISTRY",
            "REPLACE_SUPERVISOR"
        ].includes(record.operationType);

        const initiatorRole =
            record.operationType === "RECORD_REPORT"
                ? "examiner"
                : "officer";

        const permitted = registryOperation
            ? {
                admin: roles.administrator,
                treasurer: roles.treasury
            }
            : {
                [initiatorRole]: roles.initiator,
                supervisor: roles.supervisor,
                treasurer: roles.treasury
            };

        requireThat(
            Object.hasOwn(permitted, grant.role) &&
            permitted[grant.role] === grant.paymentKeyHash,
            "Role or wallet not authorized for transaction"
        );

        const registry = await readRegistry();

        if (
            record.operationType ===
            "INITIALIZE_REGISTRY"
        ) {
            requireThat(
                registry === null,
                "Supervisor Registry already exists"
            );

        } else if (
            record.operationType ===
            "REPLACE_SUPERVISOR"
        ) {
            const previous =
                record.reservationEntries.find(
                    item =>
                        item.purpose === "registry-state"
                );

            requireThat(
                registry && previous &&
                referenceKey(registry.utxo.input) ===
                    referenceKey(previous.reference),
                "Supervisor Registry changed"
            );

            requireThat(
                registry.datum.supervisor ===
                    record.previousState.supervisor &&
                String(registry.datum.version) ===
                    String(record.previousState.version),
                "Previous Supervisor state changed"
            );

        } else {
            requireThat(
                registry &&
                record.referenceInputs.length === 1 &&
                referenceKey(registry.utxo.input) ===
                    referenceKey(record.referenceInputs[0]),
                "Supervisor Registry changed"
            );

            requireThat(
                registry.datum.supervisor === roles.supervisor,
                "Current Supervisor does not match transaction"
            );
        }

        return true;
    }

    async function addWitness(
        session,
        operationId,
        { witnessCbor } = {}
    ) {
        const grant =
            await walletAuthorization.requireVerified(
                session
            );

        requireThat(
            grant.userId === session.userId,
            "Wallet session identity mismatch"
        );

        // The expected signer comes from trusted
        // wallet authorization, not the request body.

        return store.addWitness(operationId, {
            expectedSigner: grant.paymentKeyHash,
            witnessCbor,

            async authorizeWitness(record, signer) {
                const current =
                    await walletAuthorization.requireVerified(
                        session
                    );

                requireThat(
                    current.userId === session.userId &&
                    current.role === grant.role &&
                    current.paymentKeyHash === signer &&
                    signer === grant.paymentKeyHash,
                    "Wallet authorization changed"
                );

                await authorize(record, current);

                if (checkWitnessPolicy !== undefined) {
                    requireThat(
                        typeof checkWitnessPolicy === "function" &&
                        await checkWitnessPolicy({
                            session,
                            grant: current,
                            record: structuredClone(record)
                        }) === true,
                        "Application signing policy denied"
                    );
                }

                // Recheck the session after the
                // asynchronous Registry lookup.

                const latest =
                    await walletAuthorization.requireVerified(
                        session
                    );

                requireThat(
                    latest.userId === current.userId &&
                    latest.role === current.role &&
                    latest.paymentKeyHash === signer,
                    "Wallet authorization changed"
                );

                return true;
            }
        });
    }

    return Object.freeze({ addWitness });
}
