import { fromAssetUnit } from "@evitrace/blockchain-sdk";
import { referenceKey } from "./treasury.mjs";
import { isDeepStrictEqual } from "node:util";

const registryTypes = new Set([
    "INITIALIZE_REGISTRY",
    "REPLACE_SUPERVISOR"
]);

const roles = {
    ACCEPT_EVIDENCE: "officer",
    ASSIGN_EXAMINER: "officer",
    RECORD_REPORT: "examiner",
    INITIALIZE_REGISTRY: "admin",
    REPLACE_SUPERVISOR: "admin"
};

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

function validHash(value, length) {
    return typeof value === "string" &&
        value.length === length &&
        /^[a-f0-9]+$/.test(value);
}

export function createOperationContext({
    store,
    deployment,
    receipts,
    examinations,
    registryWorkflow,
    walletAuthorization,
    checkActiveWallet,
    readReviewedAcceptance,
    checkPreparationPolicy
}) {
    requireThat(
        deployment?.network === "preprod" &&
        typeof store?.get === "function" &&
        typeof walletAuthorization?.requireVerified === "function" &&
        typeof checkActiveWallet === "function" &&
        typeof readReviewedAcceptance === "function" &&
        typeof checkPreparationPolicy === "function",
        "Trusted operation context dependencies required"
    );

    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(gad, "GAD institution unavailable");

    const treasury = gad.institution.treasury;

    async function authorize(session, role) {
        const grant =
            await walletAuthorization.requireVerified(session);

        requireThat(
            grant?.userId === session.userId &&
            grant.role === role &&
            validHash(grant.paymentKeyHash, 56) &&
            checkActiveWallet(
                role, grant.paymentKeyHash
            ) === true,
            "Unauthorized operation initiator"
        );

        return grant;
    }

    async function finalizedOperation(
        operationId,
        operationType,
        subjectId,
        workflow
    ) {
        const record = await store.get(operationId);

        requireThat(
            record?.status === "APPLIED" &&
            record.atomicPreparation === true &&
            (Array.isArray(operationType)
                ? operationType.includes(record.operationType)
                : record.operationType === operationType) &&
            record.subjectId === subjectId &&
            workflow.checkApplicationApplied(record) === true,
            "Finalized previous operation required"
        );

        referenceKey(
            record.confirmedOutput.outputReference
        );

        return record;
    }

    async function resolve(session, operationId) {
        const draft = await store.get(operationId);

        requireThat(
            draft &&
            Object.hasOwn(roles, draft.operationType) &&
            ["DRAFT", "AWAITING_SIGNATURES"].includes(
                draft.status
            ),
            "Preparable operation required"
        );

        const type = draft.operationType;
        const subjectId = draft.subjectId;

        const grant = await authorize(
            session,
            roles[type]
        );

        requireThat(
            checkActiveWallet(
                "treasurer", treasury
            ) === true,
            "Active institutional Treasurer required"
        );

        let request;
        let builderInput;

        if (registryTypes.has(type)) {
            requireThat(
                subjectId === "GAD" &&
                grant.paymentKeyHash === gad.administrator,
                "Institutional Administrator required"
            );

            request = registryWorkflow.get(operationId);

            requireThat(
                request?.status === "PENDING" &&
                request.operationId === operationId &&
                request.operationType === type &&
                checkActiveWallet(
                    "supervisor",
                    request.newSupervisor
                ) === true,
                "Pending Registry request required"
            );

            builderInput = {
                administrator: grant.paymentKeyHash,
                newSupervisor: request.newSupervisor
            };

            if (type === "INITIALIZE_REGISTRY") {
                requireThat(
                    request.previous === null,
                    "Unexpected previous Registry"
                );

            } else {
                requireThat(
                    request.previous,
                    "Previous Registry required"
                );

                const previous = await finalizedOperation(
                    request.previous.operationId,
                    ["INITIALIZE_REGISTRY", "REPLACE_SUPERVISOR"],
                    "GAD",
                    registryWorkflow
                );

                requireThat(
                    isDeepStrictEqual(
                        previous.confirmedOutput.datum,
                        request.previous.datum
                    ) &&
                    referenceKey(
                        previous.confirmedOutput.outputReference
                    ) === referenceKey(
                        request.previous.outputReference
                    ),
                    "Previous Registry state mismatch"
                );

                builderInput.expectedRegistryRef =
                    request.previous.outputReference;
            }

        } else {
            const receipt = receipts.get(subjectId);
            const registry = registryWorkflow.current();

            requireThat(
                receipt &&
                validHash(receipt.assetUnit, 120) &&
                receipt.assetUnit.startsWith(
                    deployment.evidence.policyId
                ),
                "Verified Evidence identity required"
            );

            requireThat(
                registry &&
                checkActiveWallet(
                    "supervisor",
                    registry.datum.supervisor
                ) === true,
                "Finalized active Supervisor required"
            );

            referenceKey(registry.outputReference);

            builderInput = {
                assetId: fromAssetUnit(receipt.assetUnit),
                expectedRegistryRef: registry.outputReference
            };

            if (type === "ACCEPT_EVIDENCE") {
                request = receipt;

                requireThat(
                    receipt.status === "ACCEPTANCE_PENDING" &&
                    receipt.operationId === operationId &&
                    receipt.officerKeyHash === grant.paymentKeyHash,
                    "Matching pending acceptance required"
                );

                // This callback must read trusted inspection
                // records, not arbitrary HTTP request fields.

                const reviewed =
                    readReviewedAcceptance(subjectId);

                requireThat(
                    reviewed?.assetUnit === receipt.assetUnit &&
                    reviewed.eventCommitment ===
                        receipt.eventCommitment,
                    "Verified acceptance review required"
                );

                referenceKey(reviewed.evidenceReference);

                Object.assign(builderInput, {
                    officer: receipt.officerKeyHash,
                    eventCommitment: receipt.eventCommitment,
                    expectedEvidenceRef:
                        reviewed.evidenceReference
                });

            } else {
                requireThat(
                    receipts.canAssignExaminer(subjectId),
                    "Finalized Evidence receipt required"
                );

                const examination =
                    examinations.get(subjectId);

                if (type === "ASSIGN_EXAMINER") {
                    request = examination?.assignment;

                    requireThat(
                        examination?.status === "ASSIGNMENT_PENDING" &&
                        request?.operationId === operationId &&
                        request.initiator === grant.paymentKeyHash &&
                        checkActiveWallet(
                            "examiner",
                            request.examinerKeyHash
                        ) === true,
                        "Matching pending examiner assignment required"
                    );

                    const previous =
                        await finalizedOperation(
                            receipt.operationId,
                            "ACCEPT_EVIDENCE",
                            subjectId,
                            receipts
                        );

                    Object.assign(builderInput, {
                        officer: request.initiator,
                        examiner: request.examinerKeyHash,
                        eventCommitment: request.eventCommitment,
                        expectedEvidenceRef:
                            previous.confirmedOutput.outputReference
                    });

                } else {
                    request = examination?.report;

                    requireThat(
                        examination?.status === "REPORT_PENDING" &&
                        request?.operationId === operationId &&
                        request.initiator === grant.paymentKeyHash &&
                        examination.assignment.examinerKeyHash ===
                            grant.paymentKeyHash,
                        "Matching assigned examiner report required"
                    );

                    const previous =
                        await finalizedOperation(
                            examination.assignment.operationId,
                            "ASSIGN_EXAMINER",
                            subjectId,
                            examinations
                        );

                    Object.assign(builderInput, {
                        examiner: request.initiator,
                        eventCommitment: request.eventCommitment,
                        reportCommitment: request.reportCommitment,
                        expectedEvidenceRef:
                            previous.confirmedOutput.outputReference
                    });
                }
            }

            requireThat(
                validHash(builderInput.eventCommitment, 64),
                "Invalid stored event commitment"
            );

            if (type === "RECORD_REPORT") {
                requireThat(
                    validHash(builderInput.reportCommitment, 64),
                    "Invalid stored report commitment"
                );
            }
        }

        const latest = await authorize(
            session,
            roles[type]
        );

        requireThat(
            latest.paymentKeyHash === grant.paymentKeyHash,
            "Initiator wallet changed"
        );

        requireThat(
            checkPreparationPolicy({
                grant: structuredClone(latest),
                draft: structuredClone(draft),
                request: structuredClone(request),
                builderInput: structuredClone(builderInput)
            }) === true,
            "Application preparation policy denied"
        );

        return {
            operationId,
            operationType: type,
            subjectId,
            treasury,
            builderInput
        };
    }

    return Object.freeze({ resolve });
}
