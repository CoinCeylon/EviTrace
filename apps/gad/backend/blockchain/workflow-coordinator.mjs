import { isDeepStrictEqual } from "node:util";

import {
    verifyConfirmedOutput
} from "./confirmation.mjs";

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

export function createWorkflowCoordinator({
    store,
    receipts,
    examinations,
    registryWorkflow
}) {
    requireThat(
        typeof store?.get === "function" &&
        typeof store?.reconcile === "function" &&
        typeof store?.finalizeConfirmed === "function",
        "Trusted transaction store required"
    );

    const receiptHandler = {
        checkOperation:
            receipts.checkApplicationOperation,

        checkApplied:
            receipts.checkApplicationApplied,

        apply:
            receipts.applyConfirmedAcceptance
    };

    const examinationHandler = {
        checkOperation:
            examinations.checkApplicationOperation,

        checkApplied:
            examinations.checkApplicationApplied,

        apply:
            examinations.applyConfirmed
    };

    const registryHandler = {
        checkOperation:
            registryWorkflow.checkApplicationOperation,

        checkApplied:
            registryWorkflow.checkApplicationApplied,

        apply:
            registryWorkflow.applyConfirmed
    };

    const handlers = new Map([
        ["ACCEPT_EVIDENCE", receiptHandler],
        ["ASSIGN_EXAMINER", examinationHandler],
        ["RECORD_REPORT", examinationHandler],
        ["INITIALIZE_REGISTRY", registryHandler],
        ["REPLACE_SUPERVISOR", registryHandler]
    ]);

    for (const handler of handlers.values()) {
        for (const method of [
            "checkOperation",
            "checkApplied",
            "apply"
        ]) {
            requireThat(
                typeof handler[method] === "function",
                "Trusted workflow handler required"
            );
        }
    }

    function checkApplicationOperation(record) {
        const handler =
            handlers.get(record?.operationType);

        return !!(
            record?.atomicPreparation === true &&
            handler &&
            handler.checkOperation(record) === true
        );
    }

    function checkApplicationApplied(record) {
        const handler =
            handlers.get(record?.operationType);

        return !!(
            record?.atomicPreparation === true &&
            handler &&
            handler.checkApplied(record) === true
        );
    }

    async function reconcileOperation(operationId, {
        observeTransaction,
        minimumConfirmations
    } = {}) {
        requireThat(
            typeof observeTransaction === "function" &&
            Number.isSafeInteger(minimumConfirmations) &&
            minimumConfirmations >= 1,
            "Trusted confirmation configuration required"
        );

        let record = await store.get(operationId);

        requireThat(
            record?.atomicPreparation === true,
            "Atomically prepared operation required"
        );

        const handler =
            handlers.get(record.operationType);

        requireThat(
            handler,
            "Unsupported application operation"
        );

        // Idempotent recovery after successful completion.

        if (record.status === "APPLIED") {
            requireThat(
                checkApplicationApplied(record),
                "Applied application record mismatch"
            );

            return record;
        }

        requireThat(
            [
                "SUBMITTING",
                "SUBMITTED",
                "RECONCILIATION_REQUIRED",
                "CONFIRMED"
            ].includes(record.status),
            "Operation cannot be reconciled"
        );

        if (record.status !== "CONFIRMED") {
            record = await store.reconcile(
                operationId,
                {
                    observeTransaction,
                    minimumConfirmations
                }
            );
        }

        if (record.status !== "CONFIRMED") {
            return record;
        }

        // Recheck confirmation before modifying
        // the persistent application record.

        const fresh = verifyConfirmedOutput(
            record,
            await observeTransaction(record.expectedTxId),
            minimumConfirmations
        );

        requireThat(
            !fresh.pending,
            "Fresh blockchain confirmation unavailable"
        );

        requireThat(
            isDeepStrictEqual(
                normalize(fresh.datum),
                record.confirmedOutput.datum
            ) &&
            isDeepStrictEqual(
                fresh.outputReference,
                record.confirmedOutput.outputReference
            ),
            "Fresh blockchain confirmation mismatch"
        );

        // Apply only to the correct durable workflow.

        if (!checkApplicationApplied(record)) {
            handler.apply(operationId);
        }

        requireThat(
            checkApplicationApplied(record),
            "Application reconciliation incomplete"
        );

        // Existing atomic finalization performs another
        // ledger check before releasing reservations.

        return store.finalizeConfirmed(
            operationId,
            {
                observeTransaction,
                minimumConfirmations,
                checkApplicationApplied
            }
        );
    }

    return Object.freeze({
        checkApplicationOperation,
        checkApplicationApplied,
        reconcileOperation
    });
}
