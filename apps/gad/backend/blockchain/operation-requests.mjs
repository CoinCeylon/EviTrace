const policies = Object.freeze({
    ACCEPT_EVIDENCE: {
        role: "officer",
        fields: ["eventCommitment"]
    },
    ASSIGN_EXAMINER: {
        role: "officer",
        fields: ["eventCommitment", "targetKeyHash"],
        targetRole: "examiner"
    },
    RECORD_REPORT: {
        role: "examiner",
        fields: ["eventCommitment", "reportCommitment"]
    },
    INITIALIZE_REGISTRY: {
        role: "admin",
        fields: ["targetKeyHash"],
        targetRole: "supervisor"
    },
    REPLACE_SUPERVISOR: {
        role: "admin",
        fields: ["targetKeyHash"],
        targetRole: "supervisor"
    }
});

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

export function createOperationRequests({
    store,
    receipts,
    examinations,
    registryWorkflow,
    walletAuthorization,
    checkActiveWallet,
    checkRequestPolicy
}) {
    requireThat(
        typeof store?.createDraft === "function" &&
        typeof store?.get === "function" &&
        typeof walletAuthorization?.requireVerified === "function" &&
        typeof checkActiveWallet === "function" &&
        typeof checkRequestPolicy === "function",
        "Trusted request dependencies required"
    );

    function validateRequest(input) {
        requireThat(
            input &&
            typeof input === "object" &&
            !Array.isArray(input) &&
            Object.hasOwn(policies, input.operationType),
            "Unsupported operation request"
        );

        const policy = policies[input.operationType];

        const expected = [
            "operationId",
            "operationType",
            "subjectId",
            ...policy.fields
        ].sort();

        requireThat(
            JSON.stringify(Object.keys(input).sort()) ===
                JSON.stringify(expected),
            "Unexpected operation request fields"
        );

        requireThat(
            validId(input.operationId) &&
            validId(input.subjectId),
            "Invalid operation identity"
        );

        if (policy.role === "admin") {
            requireThat(
                input.subjectId === "GAD",
                "Invalid Registry subject"
            );
        }

        for (const field of policy.fields) {
            requireThat(
                validHash(
                    input[field],
                    field === "targetKeyHash" ? 56 : 64
                ),
                "Invalid request commitment or identity"
            );
        }

        return policy;
    }

    async function authorize(session, request, policy) {
        const grant =
            await walletAuthorization.requireVerified(session);

        requireThat(
            grant &&
            grant.userId === session.userId &&
            grant.role === policy.role &&
            validHash(grant.paymentKeyHash, 56),
            "Role not authorized to create this operation"
        );

        requireThat(
            checkActiveWallet(
                grant.role,
                grant.paymentKeyHash
            ) === true,
            "Initiator account is inactive"
        );

        if (policy.targetRole) {
            requireThat(
                checkActiveWallet(
                    policy.targetRole,
                    request.targetKeyHash
                ) === true,
                "Target account is inactive or incorrect"
            );
        }

        requireThat(
            checkRequestPolicy({
                grant: structuredClone(grant),
                request: structuredClone(request)
            }) === true,
            "Application request policy denied"
        );

        return grant;
    }

    function linkedRequest(request, grant) {
        const id = request.subjectId;
        let linked;
        let matches;

        switch (request.operationType) {
            case "ACCEPT_EVIDENCE":
                linked = receipts.get(id);

                if (!linked?.operationId) return false;

                matches =
                    linked.operationId === request.operationId &&
                    linked.officerKeyHash === grant.paymentKeyHash &&
                    linked.eventCommitment === request.eventCommitment;
                break;

            case "ASSIGN_EXAMINER":
                linked = examinations.get(id)?.assignment;

                if (!linked) return false;

                matches =
                    linked.operationId === request.operationId &&
                    linked.initiator === grant.paymentKeyHash &&
                    linked.examinerKeyHash === request.targetKeyHash &&
                    linked.eventCommitment === request.eventCommitment;
                break;

            case "RECORD_REPORT":
                linked = examinations.get(id)?.report;

                if (!linked) return false;

                matches =
                    linked.operationId === request.operationId &&
                    linked.initiator === grant.paymentKeyHash &&
                    linked.eventCommitment === request.eventCommitment &&
                    linked.reportCommitment === request.reportCommitment;
                break;

            default:
                linked = registryWorkflow.get(
                    request.operationId
                );

                if (!linked) return false;

                matches =
                    linked.operationType === request.operationType &&
                    linked.newSupervisor === request.targetKeyHash;
        }

        requireThat(
            matches,
            "Conflicting linked application request"
        );

        return true;
    }

    function link(request, grant) {
        const common = {
            operationId: request.operationId,
            transferId: request.subjectId
        };

        switch (request.operationType) {
            case "ACCEPT_EVIDENCE":
                return receipts.requestAcceptance({
                    ...common,
                    officerKeyHash: grant.paymentKeyHash,
                    eventCommitment: request.eventCommitment
                });

            case "ASSIGN_EXAMINER":
                return examinations.requestAssignment({
                    ...common,
                    officerKeyHash: grant.paymentKeyHash,
                    examinerKeyHash: request.targetKeyHash,
                    eventCommitment: request.eventCommitment
                });

            case "RECORD_REPORT":
                return examinations.requestReport({
                    ...common,
                    examinerKeyHash: grant.paymentKeyHash,
                    eventCommitment: request.eventCommitment,
                    reportCommitment: request.reportCommitment
                });

            default:
                return registryWorkflow.requestChange({
                    operationId: request.operationId,
                    administratorKeyHash: grant.paymentKeyHash,
                    newSupervisor: request.targetKeyHash
                });
        }
    }

    async function create(session, input) {
        const request = structuredClone(input);
        const policy = validateRequest(request);

        const grant = await authorize(
            session, request, policy
        );

        // Detect conflicting existing requests before
        // creating another draft.

        linkedRequest(request, grant);

        const draft = await store.createDraft({
            operationId: request.operationId,
            operationType: request.operationType,
            subjectId: request.subjectId
        });

        // Recheck authorization after asynchronous
        // database access.

        const latest = await authorize(
            session, request, policy
        );

        requireThat(
            latest.paymentKeyHash === grant.paymentKeyHash,
            "Initiator wallet changed"
        );

        if (!linkedRequest(request, latest)) {
            requireThat(
                draft.status === "DRAFT",
                "Unlinked operation is not a draft"
            );

            link(request, latest);
        }

        const record = await store.get(request.operationId);

        // Return only a minimal operation summary.
        // Signing payloads belong to the separate signing API.

        return {
            operationId: record.operationId,
            operationType: record.operationType,
            subjectId: record.subjectId,
            status: record.status
        };
    }

    return Object.freeze({ create });
}
