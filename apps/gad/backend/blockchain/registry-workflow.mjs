import { isDeepStrictEqual } from "node:util";
import { referenceKey } from "./treasury.mjs";

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function validHash(value, length) {
    return typeof value === "string" &&
        value.length === length &&
        /^[a-f0-9]+$/.test(value);
}

export function createRegistryWorkflow({
    db,
    deployment,
    checkSupervisor
}) {
    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(
        gad &&
        deployment.network === "preprod" &&
        typeof checkSupervisor === "function",
        "Trusted Registry dependencies required"
    );

    const administrator = gad.administrator;
    const treasury = gad.institution.treasury;

    db.exec(`
        CREATE TABLE IF NOT EXISTS gad_registry_requests (
            sequence INTEGER PRIMARY KEY AUTOINCREMENT,
            operation_id TEXT NOT NULL UNIQUE,
            record TEXT NOT NULL
        )
    `);

    function atomic(fn) {
        db.exec("BEGIN IMMEDIATE");

        try {
            const result = fn();
            db.exec("COMMIT");
            return result;
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    }

    function get(operationId) {
        const row = db.prepare(`
            SELECT record
            FROM gad_registry_requests
            WHERE operation_id = ?
        `).get(operationId);

        return row ? JSON.parse(row.record) : null;
    }

    function head() {
        const row = db.prepare(`
            SELECT record
            FROM gad_registry_requests
            WHERE json_extract(record, '$.status') != 'EXPIRED'
            ORDER BY sequence DESC
            LIMIT 1
        `).get();

        return row ? JSON.parse(row.record) : null;
    }

    function history() {
        return db.prepare(`
            SELECT record
            FROM gad_registry_requests
            ORDER BY sequence
        `).all().map(row => JSON.parse(row.record));
    }

    function operation(operationId) {
        const row = db.prepare(`
            SELECT record, status
            FROM gad_cardano_operations
            WHERE operation_id = ?
        `).get(operationId);

        if (!row) return null;

        const record = JSON.parse(row.record);

        requireThat(
            record.status === row.status,
            "Stored operation status mismatch"
        );

        return record;
    }

    function matches(request, record) {
        if (
            !request ||
            !record ||
            record.atomicPreparation !== true ||
            record.operationId !== request.operationId ||
            record.subjectId !== "GAD" ||
            record.operationType !== request.operationType ||
            record.signerRoles?.administrator !== administrator ||
            record.signerRoles?.treasury !== treasury ||
            !Array.isArray(record.requiredSigners) ||
            !isDeepStrictEqual(
                [...record.requiredSigners].sort(),
                [administrator, treasury].sort()
            ) ||
            record.expectedState?.address !== gad.registry.address ||
            record.expectedState?.assetUnit !== gad.registry.registryAssetUnit
        ) {
            return false;
        }

        const expectedVersion = request.previous
            ? String(
                BigInt(request.previous.datum.version) + 1n
            )
            : "0";

        if (!isDeepStrictEqual(
            record.expectedState.datum,
            {
                supervisor: request.newSupervisor,
                version: expectedVersion
            }
        )) {
            return false;
        }

        const stateInputs =
            (record.reservationEntries || []).filter(
                entry => [
                    "registry-seed",
                    "registry-state"
                ].includes(entry.purpose)
            );

        if (stateInputs.length !== 1) {
            return false;
        }

        if (!request.previous) {
            return (
                record.operationType === "INITIALIZE_REGISTRY" &&
                record.previousState === null &&
                stateInputs[0].purpose === "registry-seed" &&
                referenceKey(stateInputs[0].reference) ===
                    referenceKey(gad.seed)
            );
        }

        const previousOperation =
            operation(request.previous.operationId);

        return !!(
            previousOperation?.status === "APPLIED" &&
            isDeepStrictEqual(
                previousOperation.confirmedOutput?.datum,
                request.previous.datum
            ) &&
            isDeepStrictEqual(
                previousOperation.confirmedOutput?.outputReference,
                request.previous.outputReference
            ) &&
            record.operationType === "REPLACE_SUPERVISOR" &&
            stateInputs[0].purpose === "registry-state" &&
            referenceKey(stateInputs[0].reference) ===
                referenceKey(request.previous.outputReference) &&
            isDeepStrictEqual(
                record.previousState,
                request.previous.datum
            )
        );
    }

    function confirmationMatches(record) {
        return !!(
            validHash(record?.expectedTxId, 64) &&
            record.submittedTxId === record.expectedTxId &&
            record.confirmedOutput?.outputReference
                ?.transactionId === record.expectedTxId &&
            Number.isSafeInteger(
                record.confirmedOutput.outputReference.outputIndex
            ) &&
            record.confirmedOutput.outputReference.outputIndex >= 0 &&
            isDeepStrictEqual(
                record.confirmedOutput.datum,
                record.expectedState.datum
            )
        );
    }

    function checkApplicationApplied(record) {
        if (
            !record ||
            !["CONFIRMED", "APPLIED"].includes(record.status)
        ) {
            return false;
        }

        const request = get(record.operationId);

        return !!(
            request?.status === "RECORDED" &&
            matches(request, record) &&
            confirmationMatches(record) &&
            isDeepStrictEqual(
                request.confirmation,
                record.confirmedOutput
            )
        );
    }

    function finalized(request) {
        if (request?.status !== "RECORDED") {
            return null;
        }

        const record = operation(request.operationId);

        if (
            record?.status !== "APPLIED" ||
            !checkApplicationApplied(record)
        ) {
            return null;
        }

        return {
            operationId: record.operationId,
            datum: record.confirmedOutput.datum,
            outputReference:
                record.confirmedOutput.outputReference
        };
    }

    function current() {
        const state = finalized(head());

        if (
            !state ||
            checkSupervisor(state.datum.supervisor) !== true
        ) {
            return null;
        }

        return state;
    }

    // Trusted internal application entry point.
    // The API must authenticate the Administrator.

    function requestChange({
        operationId,
        administratorKeyHash,
        newSupervisor
    }) {
        requireThat(
            administratorKeyHash === administrator,
            "Institutional Administrator required"
        );

        requireThat(
            validHash(newSupervisor, 56) &&
            newSupervisor !== administrator &&
            newSupervisor !== treasury &&
            checkSupervisor(newSupervisor) === true,
            "Active Supervisor account required"
        );

        return atomic(() => {
            const latest = head();

            const previous = latest
                ? finalized(latest)
                : null;

            requireThat(
                !latest || previous,
                "Previous Registry operation not finalized"
            );

            requireThat(
                previous?.datum.supervisor !== newSupervisor,
                "Supervisor is unchanged"
            );

            const operationType = previous
                ? "REPLACE_SUPERVISOR"
                : "INITIALIZE_REGISTRY";

            const draft = operation(operationId);

            requireThat(
                draft?.status === "DRAFT" &&
                draft.subjectId === "GAD" &&
                draft.operationType === operationType,
                "Matching Registry draft required"
            );

            const request = {
                operationId,
                operationType,
                newSupervisor,
                previous,
                status: "PENDING",
                confirmation: null,
                requestedAt: new Date().toISOString()
            };

            db.prepare(`
                INSERT INTO gad_registry_requests
                    (operation_id, record)
                VALUES (?, ?)
            `).run(
                operationId,
                JSON.stringify(request)
            );

            return request;
        });
    }

    function checkApplicationOperation(record) {
        const request = head();

        return !!(
            request?.status === "PENDING" &&
            checkSupervisor(request.newSupervisor) === true &&
            matches(request, record)
        );
    }

    function applyConfirmed(operationId) {
        return atomic(() => {
            const record = operation(operationId);
            const request = get(operationId);

            requireThat(
                matches(request, record),
                "Registry operation mismatch"
            );

            requireThat(
                ["CONFIRMED", "APPLIED"].includes(record.status) &&
                confirmationMatches(record),
                "Verified Registry confirmation required"
            );

            if (checkApplicationApplied(record)) {
                return request;
            }

            requireThat(
                record.status === "CONFIRMED" &&
                request.status === "PENDING" &&
                head()?.operationId === operationId,
                "Registry operation cannot be reconciled"
            );

            const updated = {
                ...request,
                status: "RECORDED",
                confirmation: record.confirmedOutput,
                recordedAt: new Date().toISOString()
            };

            db.prepare(`
                UPDATE gad_registry_requests
                SET record = ?
                WHERE operation_id = ?
            `).run(
                JSON.stringify(updated),
                operationId
            );

            return updated;
        });
    }

    // Only retire a request after the transaction store has atomically
    // established expiry and released its reservations. Keep audit history.
    function retireExpired(operationId) {
        return atomic(() => {
            const request = get(operationId);
            const record = operation(operationId);
            const proof = record?.expiryProof;
            requireThat(
                request && matches(request, record) &&
                record.status === "EXPIRED" &&
                proof?.network === "preprod" &&
                proof.transactionId === record.expectedTxId &&
                validHash(proof.blockHash, 64) &&
                Number.isSafeInteger(proof.slot) &&
                Number.isSafeInteger(proof.expirySlot) &&
                proof.slot > proof.expirySlot &&
                typeof record.reservationsReleasedAt === "string" &&
                !db.prepare("SELECT 1 FROM gad_utxo_reservations WHERE operation_id = ?").get(operationId),
                "Verified transaction expiry and released reservations required"
            );
            if (request.status === "EXPIRED") return request;
            requireThat(request.status === "PENDING" &&
                head()?.operationId === operationId,
                "Only the latest pending Registry request can be retired");
            const updated = {...request, status: "EXPIRED", expiryProof: proof,
                expiredAt: record.expiredAt};
            db.prepare("UPDATE gad_registry_requests SET record = ? WHERE operation_id = ?")
                .run(JSON.stringify(updated), operationId);
            return updated;
        });
    }

    return Object.freeze({
        retireExpired,
        get,
        history,
        current,
        requestChange,
        checkApplicationOperation,
        checkApplicationApplied,
        applyConfirmed
    });
}
