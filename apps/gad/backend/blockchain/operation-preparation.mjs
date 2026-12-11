import {
    buildGadEvidenceOperation
} from "./evidence.mjs";

import {
    buildGadRegistryOperation
} from "./registry.mjs";

import {
    buildBoundedOperation
} from "./validity.mjs";

import {
    selectActualReservations
} from "./transaction-inputs.mjs";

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

const registryTypes = new Set([
    "INITIALIZE_REGISTRY",
    "REPLACE_SUPERVISOR"
]);

const evidenceTypes = new Set([
    "ACCEPT_EVIDENCE",
    "ASSIGN_EXAMINER",
    "RECORD_REPORT"
]);

export function createOperationPreparation({
    store,
    workflows,
    deployment
}) {
    requireThat(
        typeof store?.get === "function" &&
        typeof store?.prepareReserved === "function" &&
        typeof workflows?.checkApplicationOperation === "function" &&
        deployment?.network === "preprod",
        "Trusted preparation dependencies required"
    );

    // Internal service only.
    // Never pass unvalidated HTTP request fields
    // directly into this function.

    async function prepareLinkedOperation(
        operationId,
        {
            adapter,
            validFromSlot,
            validUntilSlot,
            authorizePlan,
            build
        } = {}
    ) {
        const draft = await store.get(operationId);

        requireThat(
            draft &&
            (
                registryTypes.has(draft.operationType) ||
                evidenceTypes.has(draft.operationType)
            ),
            "Supported operation required"
        );

        // A retry must not replace an existing
        // unsigned transaction or its signatures.

        if (draft.status === "AWAITING_SIGNATURES") {
            requireThat(
                draft.atomicPreparation === true &&
                workflows.checkApplicationOperation(draft) === true,
                "Existing operation no longer authorized"
            );

            if (authorizePlan) {
                await authorizePlan(structuredClone(draft));
            }

            return draft;
        }

        requireThat(
            draft.status === "DRAFT",
            "Operation is not a preparable draft"
        );

        requireThat(
            typeof build === "function",
            "Trusted operation builder required"
        );

        const plan = await buildBoundedOperation({
            adapter,
            validFromSlot,
            validUntilSlot,

            build: scopedAdapter =>
                build(scopedAdapter, structuredClone(draft))
        });

        requireThat(
            plan.operationType === draft.operationType,
            "Constructed operation type mismatch"
        );

        // Inspect the actual completed transaction,
        // rather than trusting candidate funding inputs.

        const actual = selectActualReservations(plan);

        // This is only an in-memory candidate record.
        // It has not yet been persisted or reserved.

        const candidate = normalize({
            ...draft,

            atomicPreparation: true,
            status: "AWAITING_SIGNATURES",

            unsignedTx: plan.unsignedTx,
            requiredSigners: plan.requiredSigners,
            signerRoles: plan.signerRoles,

            previousState: plan.previousState ?? null,
            expectedState: plan.expectedState,

            reservationEntries: actual.selected,
            referenceInputs: actual.referenceInputs
        });

        requireThat(
            workflows.checkApplicationOperation(candidate) === true,
            "Application operation mismatch"
        );

        // The transaction store independently checks
        // the body hash, signer set and actual inputs.
        //
        // Transaction preparation and reservations
        // are then committed atomically.

        if (authorizePlan) {
            await authorizePlan(structuredClone(candidate));
        }

        return store.prepareReserved(
            operationId,
            plan
        );
    }

    // Concrete integration with the existing GAD
    // transaction builders and shared Blockchain SDK.
    //
    // builderInput must originate from trusted
    // application records and Treasury configuration.

    async function prepareGadOperation(
        operationId,
        {
            adapter,
            validFromSlot,
            validUntilSlot,
            authorizePlan,
            builderInput
        }
    ) {
        const input = structuredClone(builderInput);

        return prepareLinkedOperation(
            operationId,
            {
                adapter,
                validFromSlot,
                validUntilSlot,
                authorizePlan,

                async build(scopedAdapter, draft) {
                    const builder =
                        registryTypes.has(draft.operationType)
                            ? buildGadRegistryOperation
                            : buildGadEvidenceOperation;

                    return builder({
                        ...input,

                        adapter: scopedAdapter,
                        deployment,

                        operationType:
                            draft.operationType
                    });
                }
            }
        );
    }

    return Object.freeze({
        prepareLinkedOperation,
        prepareGadOperation
    });
}
