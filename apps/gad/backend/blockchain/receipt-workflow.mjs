import { isDeepStrictEqual } from "node:util";

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function validId(value) {
    return typeof value === "string" &&
        /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function validHash(value, length) {
    return typeof value === "string" &&
        value.length === length &&
        /^[a-f0-9]+$/.test(value);
}

export function createReceiptWorkflow({
    db,
    deployment
}) {
    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    const police = deployment.institutions.find(
        item => item.id === "police-b"
    );

    requireThat(
        gad && police &&
        deployment.network === "preprod",
        "Trusted Preprod deployment required"
    );

    db.exec(`
        CREATE TABLE IF NOT EXISTS gad_cardano_receipts (
            transfer_id TEXT PRIMARY KEY,
            asset_unit TEXT NOT NULL UNIQUE,
            operation_id TEXT UNIQUE,
            record TEXT NOT NULL
        )
    `);

    function get(transferId) {
        const row = db.prepare(`
            SELECT record
            FROM gad_cardano_receipts
            WHERE transfer_id = ?
        `).get(transferId);

        return row ? JSON.parse(row.record) : null;
    }

    function byOperation(operationId) {
        const row = db.prepare(`
            SELECT record
            FROM gad_cardano_receipts
            WHERE operation_id = ?
        `).get(operationId);

        return row ? JSON.parse(row.record) : null;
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

    // Internal trusted entry point only.
    // The future Police B integration must perform
    // sender, document and blockchain verification first.

    function registerVerifiedTransfer({
        transferId,
        assetUnit
    }) {
        requireThat(
            validId(transferId) &&
            validHash(assetUnit, 120) &&
            assetUnit.startsWith(
                deployment.evidence.policyId
            ),
            "Invalid verified transfer identity"
        );

        const record = {
            transferId,
            assetUnit,
            status: "AWAITING_ACCEPTANCE",
            operationId: null,
            officerKeyHash: null,
            eventCommitment: null,
            receipt: null
        };

        db.prepare(`
            INSERT INTO gad_cardano_receipts
            (transfer_id, asset_unit, operation_id, record)
            VALUES (?, ?, NULL, ?)
        `).run(
            transferId,
            assetUnit,
            JSON.stringify(record)
        );

        return record;
    }

    function requestAcceptance({
        transferId,
        operationId,
        officerKeyHash,
        eventCommitment
    }) {
        requireThat(
            validId(operationId) &&
            validHash(officerKeyHash, 56) &&
            validHash(eventCommitment, 64),
            "Invalid acceptance request"
        );

        const previous = get(transferId);
        const draft = operation(operationId);

        requireThat(
            previous?.status === "AWAITING_ACCEPTANCE",
            "Transfer is not awaiting acceptance"
        );

        requireThat(
            draft?.status === "DRAFT" &&
            draft.operationType === "ACCEPT_EVIDENCE" &&
            draft.subjectId === transferId,
            "Matching acceptance draft required"
        );

        const updated = {
            ...previous,
            status: "ACCEPTANCE_PENDING",
            operationId,
            officerKeyHash,
            eventCommitment
        };

        const result = db.prepare(`
            UPDATE gad_cardano_receipts
            SET operation_id = ?, record = ?
            WHERE transfer_id = ? AND record = ?
        `).run(
            operationId,
            JSON.stringify(updated),
            transferId,
            JSON.stringify(previous)
        );

        requireThat(
            result.changes === 1,
            "Transfer changed concurrently"
        );

        return updated;
    }

    function matchesReceipt(receipt, record) {
        const state = record?.expectedState;
        const previous = record?.previousState;
        const datum = state?.datum;

        return !!(
            receipt &&
            record?.atomicPreparation === true &&
            record.operationId === receipt.operationId &&
            record.subjectId === receipt.transferId &&
            record.operationType === "ACCEPT_EVIDENCE" &&
            record.signerRoles?.initiator ===
                receipt.officerKeyHash &&
            record.signerRoles?.treasury ===
                gad.institution.treasury &&
            state?.address === deployment.evidence.address &&
            state.assetUnit === receipt.assetUnit &&
            previous?.custodian ===
                police.institution.treasury &&
            previous.pendingRecipient ===
                gad.institution.treasury &&
            datum?.assetName ===
                receipt.assetUnit.slice(56) &&
            datum.custodian ===
                gad.institution.treasury &&
            datum.pendingRecipient === null &&
            datum.assignedExaminer === null &&
            datum.eventCommitment ===
                receipt.eventCommitment &&
            typeof previous.version === "string" &&
            /^[0-9]+$/.test(previous.version) &&
            typeof datum.version === "string" &&
            /^[0-9]+$/.test(datum.version) &&
            BigInt(datum.version) ===
                BigInt(previous.version) + 1n
        );
    }

    function checkApplicationOperation(record) {
        const receipt = byOperation(record.operationId);

        return (
            receipt?.status === "ACCEPTANCE_PENDING" &&
            matchesReceipt(receipt, record)
        );
    }

    function confirmationMatches(record) {
        return !!(
            validHash(record.expectedTxId, 64) &&
            record.submittedTxId === record.expectedTxId &&
            record.confirmedOutput?.outputReference
                ?.transactionId === record.expectedTxId &&
            Number.isSafeInteger(
                record.confirmedOutput.outputReference
                    .outputIndex
            ) &&
            record.confirmedOutput.outputReference
                .outputIndex >= 0 &&
            isDeepStrictEqual(
                record.confirmedOutput.datum,
                record.expectedState.datum
            )
        );
    }

    function checkApplicationApplied(record) {
        const receipt = byOperation(record.operationId);

        return !!(
            receipt?.status === "ACCEPTED" &&
            matchesReceipt(receipt, record) &&
            confirmationMatches(record) &&
            receipt.receipt?.transactionId ===
                record.expectedTxId &&
            isDeepStrictEqual(
                receipt.receipt.confirmedOutput,
                record.confirmedOutput
            )
        );
    }

    function applyConfirmedAcceptance(operationId) {
        db.exec("BEGIN IMMEDIATE");

        try {
            const record = operation(operationId);
            const receipt = byOperation(operationId);

            requireThat(
                matchesReceipt(receipt, record),
                "Acceptance operation mismatch"
            );

            requireThat(
                ["CONFIRMED", "APPLIED"].includes(
                    record.status
                ) &&
                confirmationMatches(record),
                "Verified blockchain confirmation required"
            );

            if (checkApplicationApplied(record)) {
                db.exec("COMMIT");
                return receipt;
            }

            requireThat(
                record.status === "CONFIRMED" &&
                receipt.status === "ACCEPTANCE_PENDING",
                "Acceptance cannot be reconciled"
            );

            const updated = {
                ...receipt,
                status: "ACCEPTED",

                receipt: {
                    transactionId: record.expectedTxId,
                    confirmedOutput: record.confirmedOutput,
                    appliedAt: new Date().toISOString()
                }
            };

            const result = db.prepare(`
                UPDATE gad_cardano_receipts
                SET record = ?
                WHERE transfer_id = ? AND record = ?
            `).run(
                JSON.stringify(updated),
                receipt.transferId,
                JSON.stringify(receipt)
            );

            requireThat(
                result.changes === 1,
                "Receipt changed concurrently"
            );

            db.exec("COMMIT");
            return updated;

        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    }

    function canAssignExaminer(transferId) {
        const receipt = get(transferId);

        if (receipt?.status !== "ACCEPTED") {
            return false;
        }

        const record = operation(receipt.operationId);

        return (
            record?.status === "APPLIED" &&
            checkApplicationApplied(record)
        );
    }

    return Object.freeze({
        get,
        registerVerifiedTransfer,
        requestAcceptance,
        checkApplicationOperation,
        checkApplicationApplied,
        applyConfirmedAcceptance,
        canAssignExaminer
    });
}
