import { createTransactionReview } from "./transaction-review.mjs";
import {
    createTransactionAuthorization
} from "./transaction-authorization.mjs";

function fail(status, message) {
    const error = new Error(message);
    error.status = status;
    throw error;
}

function signingSequence(record) {
    const roles = record.signerRoles;

    if ([
        "INITIALIZE_REGISTRY",
        "REPLACE_SUPERVISOR"
    ].includes(record.operationType)) {
        return [
            ["admin", roles.administrator],
            ["treasurer", roles.treasury]
        ];
    }

    if (![
        "ACCEPT_EVIDENCE",
        "ASSIGN_EXAMINER",
        "RECORD_REPORT"
    ].includes(record.operationType)) {
        fail(409, "Unsupported operation type");
    }

    return [
        [
            record.operationType === "RECORD_REPORT"
                ? "examiner"
                : "officer",
            roles.initiator
        ],
        ["supervisor", roles.supervisor],
        ["treasurer", roles.treasury]
    ];
}

export function createOperationApi({
    store,
    walletAuthorization,
    readRegistry,
    checkOperationAccess,
    checkSigningAllowed,
    listOperationIds,
    frontendSigningEnabled = false
} = {}) {
    if (
        typeof store?.get !== "function" ||
        typeof walletAuthorization?.requireVerified !== "function" ||
        typeof readRegistry !== "function" ||
        typeof checkOperationAccess !== "function" ||
        typeof checkSigningAllowed !== "function"
    ) {
        throw new Error(
            "Trusted operation API dependencies required"
        );
    }

    async function verifiedGrant(session) {
        let grant;

        try {
            grant =
                await walletAuthorization.requireVerified(
                    session
                );
        } catch {
            fail(403, "Verified wallet required");
        }

        if (
            !grant ||
            grant.userId !== session.userId
        ) {
            fail(403, "Wallet identity mismatch");
        }

        return grant;
    }

    async function access(session, operationId, action) {
        const grant = await verifiedGrant(session);

        const record = await store.get(operationId);

        if (
            !record ||
            record.atomicPreparation !== true
        ) {
            fail(404, "Operation unavailable");
        }

        const sequence = signingSequence(record);

        const position = sequence.findIndex(
            ([role, key]) =>
                role === grant.role &&
                key === grant.paymentKeyHash
        );

        if (
            position === -1 ||
            (
                grant.role === "treasurer" &&
                record.collectedWitnesses.length < position
            )
        ) {
            fail(404, "Operation unavailable");
        }

        if (
            await checkOperationAccess({
                session,
                grant,
                record: structuredClone(record),
                action
            }) !== true
        ) {
            fail(404, "Operation unavailable");
        }

        return {
            grant,
            record,
            sequence,
            position
        };
    }

    const authorization =
        createTransactionAuthorization({
            store,
            walletAuthorization,
            readRegistry,

            async checkWitnessPolicy({
                session,
                grant,
                record
            }) {
                return (
                    await checkOperationAccess({
                        session,
                        grant,
                        record,
                        action: "sign"
                    }) === true &&
                    await checkSigningAllowed({
                        session,
                        grant,
                        record
                    }) === true
                );
            }
        });

    async function getOperation(session, operationId, includePayload = true) {
        const {
            grant,
            record,
            sequence,
            position
        } = await access(
            session,
            operationId,
            "read"
        );

        const signatureCount =
            record.collectedWitnesses.length;

        const nextSigner =
            record.status === "AWAITING_SIGNATURES"
                ? sequence[signatureCount]?.[0] ?? null
                : null;

        let canSign = false;

        if (
            record.status === "AWAITING_SIGNATURES" &&
            position === signatureCount
        ) {
            canSign =
                await checkOperationAccess({
                    session,
                    grant,
                    record: structuredClone(record),
                    action: "sign"
                }) === true &&
                await checkSigningAllowed({
                    session,
                    grant,
                    record: structuredClone(record)
                }) === true;
        }

        const review = canSign && includePayload
            ? await createTransactionReview(record)
            : undefined;

        const latest = await verifiedGrant(session);

        if (
            latest.role !== grant.role ||
            latest.paymentKeyHash !== grant.paymentKeyHash
        ) {
            fail(403, "Wallet authorization changed");
        }

        return {
            operationId: record.operationId,
            operationType: record.operationType,
            subjectId: record.subjectId,
            status: record.status,
            transactionId: record.expectedTxId,
            signatureCount,
            requiredSignatureCount: sequence.length,
            nextSigner,
            canSign,

            approvals: sequence.map(
                ([role, key]) => ({
                    role,
                    signed: record.collectedWitnesses.some(
                        item => item.signer === key
                    )
                })
            ),

            // Only the next eligible signer receives
            // the unsigned transaction.

            ...(canSign && includePayload
                ? { unsignedTx: record.unsignedTx, review }
                : {})
        };
    }

    async function addWitness(
        session,
        operationId,
        { witnessCbor } = {}
    ) {
        if (
            typeof witnessCbor !== "string" ||
            witnessCbor.length > 65536 ||
            !/^(?:[a-fA-F0-9]{2})+$/.test(witnessCbor)
        ) {
            fail(400, "Invalid transaction witness");
        }

        const {
            record,
            position,
            grant
        } = await access(
            session,
            operationId,
            "sign"
        );

        if (
            record.status !== "AWAITING_SIGNATURES" ||
            position !== record.collectedWitnesses.length
        ) {
            fail(409, "Transaction is not awaiting your signature");
        }

        if (
            await checkSigningAllowed({
                session,
                grant,
                record: structuredClone(record)
            }) !== true
        ) {
            fail(409, "Transaction signing unavailable");
        }

        let result;

        try {
            result = await authorization.addWitness(
                session,
                operationId,
                { witnessCbor }
            );
        } catch {
            fail(
                409,
                "Witness rejected or transaction state changed"
            );
        }

        return {
            operationId: result.operationId,
            status: result.status,
            signatureCount:
                result.collectedWitnesses.length
        };
    }

    async function listOperations(session) {
        const grant = await verifiedGrant(session);
        const ids = await listOperationIds({ session, grant });
        if (!Array.isArray(ids) || ids.length > 100 ||
            ids.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
            fail(500, "Invalid operation index");
        }
        const operations = [];
        for (const id of new Set(ids)) {
            try {
                operations.push(await getOperation(session, id, false));
            } catch (error) {
                if (error.status !== 404) throw error;
            }
        }
        const latest = await verifiedGrant(session);
        if (latest.role !== grant.role || latest.paymentKeyHash !== grant.paymentKeyHash) {
            fail(403, "Wallet authorization changed");
        }
        return { operations, candidateLimit: 100 };
    }

    return Object.freeze({
        getOperation,
        addWitness,
        frontendSigningEnabled: frontendSigningEnabled === true,
        ...(typeof listOperationIds === "function" ? { listOperations } : {})
    });
}
