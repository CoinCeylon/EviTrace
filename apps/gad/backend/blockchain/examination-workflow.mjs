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

export function createExaminationWorkflow({
    db,
    deployment,
    receipts
}) {
    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(
        gad && deployment.network === "preprod",
        "Trusted Preprod deployment required"
    );

    db.exec(`
        CREATE TABLE IF NOT EXISTS gad_cardano_examinations (
            transfer_id TEXT PRIMARY KEY,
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

    function get(transferId) {
        const row = db.prepare(`
            SELECT record
            FROM gad_cardano_examinations
            WHERE transfer_id = ?
        `).get(transferId);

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

    function save(record) {
        db.prepare(`
            INSERT INTO gad_cardano_examinations
                (transfer_id, record)
            VALUES (?, ?)
            ON CONFLICT(transfer_id)
            DO UPDATE SET record = excluded.record
        `).run(
            record.transferId,
            JSON.stringify(record)
        );

        return record;
    }

    function requireDraft(
        operationId,
        transferId,
        operationType
    ) {
        const draft = operation(operationId);

        requireThat(
            draft?.status === "DRAFT" &&
            draft.subjectId === transferId &&
            draft.operationType === operationType,
            "Matching operation draft required"
        );
    }

    function confirmationMatches(record) {
        return !!(
            record &&
            validHash(record.expectedTxId, 64) &&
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

    function receiptOperation(transferId) {
        if (!receipts.canAssignExaminer(transferId)) {
            return null;
        }

        const receipt = receipts.get(transferId);

        return operation(receipt.operationId);
    }

    function matchesTransition(
        record,
        previous,
        transferId,
        request,
        type
    ) {
        if (
            !record ||
            !previous ||
            !request ||
            previous.status !== "APPLIED" ||
            !confirmationMatches(previous) ||
            record.atomicPreparation !== true ||
            record.operationId !== request.operationId ||
            record.operationType !== type ||
            record.subjectId !== transferId ||
            record.signerRoles?.initiator !== request.initiator ||
            record.signerRoles?.treasury !== gad.institution.treasury ||
            record.expectedState?.address !== deployment.evidence.address ||
            record.expectedState?.assetUnit !== previous.expectedState.assetUnit ||
            !isDeepStrictEqual(
                record.previousState,
                previous.confirmedOutput.datum
            )
        ) {
            return false;
        }

        const oldDatum = previous.confirmedOutput.datum;

        if (
            oldDatum.custodian !== gad.institution.treasury ||
            oldDatum.pendingRecipient !== null ||
            oldDatum.reportCommitment !== null ||
            typeof oldDatum.version !== "string" ||
            !/^[0-9]+$/.test(oldDatum.version)
        ) {
            return false;
        }

        const stateInputs =
            record.reservationEntries?.filter(
                item => item.purpose === "evidence-state"
            ) || [];

        if (
            stateInputs.length !== 1 ||
            referenceKey(stateInputs[0].reference) !==
                referenceKey(previous.confirmedOutput.outputReference)
        ) {
            return false;
        }

        const expectedDatum = {
            ...oldDatum,
            eventCommitment: request.eventCommitment,
            version: String(BigInt(oldDatum.version) + 1n)
        };

        if (type === "ASSIGN_EXAMINER") {
            if (oldDatum.assignedExaminer !== null) {
                return false;
            }

            expectedDatum.assignedExaminer =
                request.examinerKeyHash;

        } else {
            if (
                oldDatum.assignedExaminer !==
                    request.initiator
            ) {
                return false;
            }

            expectedDatum.reportCommitment =
                request.reportCommitment;
        }

        return isDeepStrictEqual(
            record.expectedState.datum,
            expectedDatum
        );
    }

    // Internal calls only. The future API must obtain
    // these identities and commitments from trusted records.

    function requestAssignment({
        transferId,
        operationId,
        officerKeyHash,
        examinerKeyHash,
        eventCommitment
    }) {
        requireThat(
            validHash(officerKeyHash, 56) &&
            validHash(examinerKeyHash, 56) &&
            validHash(eventCommitment, 64) &&
            officerKeyHash !== examinerKeyHash &&
            examinerKeyHash !== gad.institution.treasury,
            "Invalid examiner assignment"
        );

        return atomic(() => {
            requireThat(
                receiptOperation(transferId),
                "Finalized evidence receipt required"
            );

            requireThat(
                !get(transferId),
                "Examiner assignment already exists"
            );

            requireDraft(
                operationId,
                transferId,
                "ASSIGN_EXAMINER"
            );

            return save({
                transferId,
                status: "ASSIGNMENT_PENDING",

                assignment: {
                    operationId,
                    initiator: officerKeyHash,
                    examinerKeyHash,
                    eventCommitment,
                    confirmation: null
                },

                report: null
            });
        });
    }

    function assignmentMatches(workflow, record) {
        return matchesTransition(
            record,
            receiptOperation(workflow.transferId),
            workflow.transferId,
            workflow.assignment,
            "ASSIGN_EXAMINER"
        );
    }

    function appliedAssignment(workflow) {
        if (!workflow?.assignment?.confirmation) {
            return null;
        }

        const record = operation(
            workflow.assignment.operationId
        );

        return (
            record?.status === "APPLIED" &&
            confirmationMatches(record) &&
            assignmentMatches(workflow, record) &&
            isDeepStrictEqual(
                workflow.assignment.confirmation,
                record.confirmedOutput
            )
        ) ? record : null;
    }

    function canStartExamination(
        transferId,
        examinerKeyHash
    ) {
        const workflow = get(transferId);

        return !!(
            workflow?.status === "EXAMINER_ASSIGNED" &&
            workflow.assignment.examinerKeyHash === examinerKeyHash &&
            appliedAssignment(workflow)
        );
    }

    function startExamination({
        transferId,
        examinerKeyHash
    }) {
        return atomic(() => {
            requireThat(
                canStartExamination(
                    transferId,
                    examinerKeyHash
                ),
                "Finalized assignment and assigned examiner required"
            );

            const workflow = get(transferId);

            return save({
                ...workflow,
                status: "EXAMINATION_IN_PROGRESS",
                startedAt: new Date().toISOString()
            });
        });
    }

    function completeExamination({
        transferId,
        examinerKeyHash
    }) {
        return atomic(() => {
            const workflow = get(transferId);

            requireThat(
                workflow?.status === "EXAMINATION_IN_PROGRESS" &&
                workflow.assignment.examinerKeyHash === examinerKeyHash &&
                appliedAssignment(workflow),
                "Active examination and assigned examiner required"
            );

            return save({
                ...workflow,
                status: "EXAMINATION_COMPLETED",
                completedAt: new Date().toISOString()
            });
        });
    }

    function requestReport({
        transferId,
        operationId,
        examinerKeyHash,
        eventCommitment,
        reportCommitment
    }) {
        requireThat(
            validHash(examinerKeyHash, 56) &&
            validHash(eventCommitment, 64) &&
            validHash(reportCommitment, 64),
            "Invalid report request"
        );

        return atomic(() => {
            const workflow = get(transferId);

            requireThat(
                workflow?.status === "EXAMINATION_COMPLETED" &&
                workflow.assignment.examinerKeyHash === examinerKeyHash &&
                appliedAssignment(workflow),
                "Completed examination and assigned examiner required"
            );

            requireDraft(
                operationId,
                transferId,
                "RECORD_REPORT"
            );

            return save({
                ...workflow,
                status: "REPORT_PENDING",

                report: {
                    operationId,
                    initiator: examinerKeyHash,
                    eventCommitment,
                    reportCommitment,
                    confirmation: null
                }
            });
        });
    }

    function reportMatches(workflow, record) {
        return matchesTransition(
            record,
            appliedAssignment(workflow),
            workflow.transferId,
            workflow.report,
            "RECORD_REPORT"
        );
    }

    function checkApplicationOperation(record) {
        const workflow = get(record.subjectId);

        if (!workflow) return false;

        if (record.operationType === "ASSIGN_EXAMINER") {
            return (
                workflow.status === "ASSIGNMENT_PENDING" &&
                assignmentMatches(workflow, record)
            );
        }

        if (record.operationType === "RECORD_REPORT") {
            return (
                workflow.status === "REPORT_PENDING" &&
                reportMatches(workflow, record)
            );
        }

        return false;
    }

    function checkApplicationApplied(record) {
        const workflow = get(record.subjectId);

        if (
            !workflow ||
            !confirmationMatches(record) ||
            !["CONFIRMED", "APPLIED"].includes(record.status)
        ) {
            return false;
        }

        if (record.operationType === "ASSIGN_EXAMINER") {
            return (
                assignmentMatches(workflow, record) &&
                isDeepStrictEqual(
                    workflow.assignment.confirmation,
                    record.confirmedOutput
                )
            );
        }

        if (record.operationType === "RECORD_REPORT") {
            return (
                reportMatches(workflow, record) &&
                isDeepStrictEqual(
                    workflow.report.confirmation,
                    record.confirmedOutput
                )
            );
        }

        return false;
    }

    function applyConfirmed(operationId) {
        return atomic(() => {
            const record = operation(operationId);

            requireThat(
                record &&
                ["CONFIRMED", "APPLIED"].includes(record.status) &&
                confirmationMatches(record),
                "Verified blockchain confirmation required"
            );

            const workflow = get(record.subjectId);

            if (checkApplicationApplied(record)) {
                return workflow;
            }

            requireThat(
                record.status === "CONFIRMED" &&
                checkApplicationOperation(record),
                "Application operation mismatch"
            );

            if (record.operationType === "ASSIGN_EXAMINER") {
                return save({
                    ...workflow,
                    status: "EXAMINER_ASSIGNED",

                    assignment: {
                        ...workflow.assignment,
                        confirmation: record.confirmedOutput
                    }
                });
            }

            return save({
                ...workflow,
                status: "REPORT_RECORDED",

                report: {
                    ...workflow.report,
                    confirmation: record.confirmedOutput
                }
            });
        });
    }

    function canIssueReport(transferId) {
        const workflow = get(transferId);

        if (workflow?.status !== "REPORT_RECORDED") {
            return false;
        }

        const record = operation(
            workflow.report.operationId
        );

        return (
            record?.status === "APPLIED" &&
            checkApplicationApplied(record)
        );
    }

    return Object.freeze({
        get,
        requestAssignment,
        canStartExamination,
        startExamination,
        completeExamination,
        requestReport,
        checkApplicationOperation,
        checkApplicationApplied,
        applyConfirmed,
        canIssueReport
    });
}
