import {
    readTransactionExpiry,
    verifyExpiryObservation
} from "./expiry.mjs";

import { isDeepStrictEqual } from "node:util";
import {
    schema as reservationSchema,
    prepareRows as prepareReservationRows
} from "./reservations.mjs";

import {
    selectActualReservations
} from "./transaction-inputs.mjs";

import { verifyConfirmedOutput } from "./confirmation.mjs";
import {
    getTransactionBodyHash,
    verifyRequiredSignatures,
    mergeTransactionWitnesses,
    submitSignedTransaction
} from "@evitrace/blockchain-sdk";

const defaultSdk = {
    getTransactionBodyHash,
    verifyRequiredSignatures,
    mergeTransactionWitnesses,
    submitSignedTransaction
};

const operationTypes = new Set([
    "INITIALIZE_REGISTRY",
    "REPLACE_SUPERVISOR",
    "ACCEPT_EVIDENCE",
    "ASSIGN_EXAMINER",
    "RECORD_REPORT"
]);

const schema = `
CREATE TABLE IF NOT EXISTS gad_cardano_operations (
    operation_id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    record TEXT NOT NULL
);
`;

function encode(value) {
    return JSON.stringify(
        value,
        (_, item) =>
            typeof item === "bigint"
                ? item.toString()
                : item
    );
}

function validateId(id) {
    if (
        typeof id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(id)
    ) {
        throw new Error("Invalid identifier");
    }
}

function normalizeSigners(signers) {
    if (!Array.isArray(signers) || !signers.length) {
        throw new Error("Required signers missing");
    }

    const normalized = signers.map(hash => {
        if (
            typeof hash !== "string" ||
            !/^[a-fA-F0-9]{56}$/.test(hash)
        ) {
            throw new Error("Invalid signer hash");
        }

        return hash.toLowerCase();
    });

    if (new Set(normalized).size !== normalized.length) {
        throw new Error("Duplicate required signer");
    }

    return normalized.sort();
}

function createStore(driver, sdk) {
    async function get(operationId) {
        validateId(operationId);

        const row = await driver.get(
            `SELECT record FROM gad_cardano_operations
             WHERE operation_id = $1`,
            [operationId]
        );

        return row ? JSON.parse(row.record) : null;
    }

    async function createDraft({
        operationId,
        operationType,
        subjectId
    }) {
        validateId(operationId);
        validateId(subjectId);

        if (!operationTypes.has(operationType)) {
            throw new Error("Unsupported operation type");
        }

        const now = new Date().toISOString();

        const record = {
            operationId,
            operationType,
            subjectId,
            status: "DRAFT",
            unsignedTx: null,
            expectedTxId: null,
            requiredSigners: [],
            collectedWitnesses: [],
            expectedState: null,
            createdAt: now,
            updatedAt: now
        };

        await driver.run(
            `INSERT INTO gad_cardano_operations
             (operation_id, status, record)
             VALUES ($1, $2, $3)
             ON CONFLICT (operation_id) DO NOTHING`,
            [operationId, record.status, encode(record)]
        );

        const existing = await get(operationId);

        if (
            existing.operationType !== operationType ||
            existing.subjectId !== subjectId
        ) {
            throw new Error("Operation ID conflict");
        }

        return existing;
    }

    async function prepareInternal(operationId, {
        unsignedTx,
        requiredSigners,
        expectedState
    }, plan = null) {
        const record = await get(operationId);

        if (!record) {
            throw new Error("Operation not found");
        }

        if (record.status !== "DRAFT") {
            throw new Error("Operation is not a draft");
        }

        if (
            typeof unsignedTx !== "string" ||
            !/^(?:[a-fA-F0-9]{2})+$/.test(unsignedTx)
        ) {
            throw new Error("Invalid unsigned CBOR");
        }

        const signers = normalizeSigners(requiredSigners);

        const expectedCount = (
            record.operationType === "INITIALIZE_REGISTRY" ||
            record.operationType === "REPLACE_SUPERVISOR"
        ) ? 2 : 3;

        if (signers.length !== expectedCount) {
            throw new Error("Incorrect number of required signers");
        }

        if (
            !expectedState ||
            typeof expectedState !== "object" ||
            Array.isArray(expectedState)
        ) {
            throw new Error("Expected blockchain state missing");
        }

        const transactionId =
            await sdk.getTransactionBodyHash(unsignedTx);

        if (
            typeof transactionId !== "string" ||
            !/^[a-f0-9]{64}$/.test(transactionId)
        ) {
            throw new Error("Invalid transaction body hash");
        }

        const signatureStatus =
            await sdk.verifyRequiredSignatures(unsignedTx);

        if (
            signatureStatus.transactionId !== transactionId
        ) {
            throw new Error("Transaction identity mismatch");
        }

        if (
            signatureStatus.signedBy.length !== 0 ||
            signatureStatus.isComplete
        ) {
            throw new Error("Expected an unsigned transaction");
        }

        const actualSigners = normalizeSigners(
            signatureStatus.requiredSigners
        );

        if (encode(signers) !== encode(actualSigners)) {
            throw new Error("Transaction signer mismatch");
        }

        let atomicData = null;

        if (plan) {
            if (
                plan.operationType !==
                    record.operationType
            ) {
                throw new Error("Operation type mismatch");
            }

            const registryOperation = [
                "INITIALIZE_REGISTRY",
                "REPLACE_SUPERVISOR"
            ].includes(record.operationType);

            const roleNames = registryOperation
                ? ["administrator", "treasury"]
                : ["initiator", "supervisor", "treasury"];

            if (
                !plan.signerRoles ||
                encode(Object.keys(
                    plan.signerRoles
                ).sort()) !== encode(roleNames.sort())
            ) {
                throw new Error("Incorrect signer roles");
            }

            const roleSigners = normalizeSigners(
                Object.values(plan.signerRoles)
            );

            if (encode(roleSigners) !== encode(signers)) {
                throw new Error("Signer role mismatch");
            }

            atomicData = selectActualReservations(plan);
        }

        const updated = {
            ...record,
            ...(atomicData ? {
                atomicPreparation: true,
                signerRoles: plan.signerRoles,
                reservationEntries: atomicData.selected,
                referenceInputs: atomicData.referenceInputs,
                previousState: plan.previousState ?? null
            } : {}),
            unsignedTx,
            expectedTxId: transactionId,
            requiredSigners: signers,
            expectedState,
            status: "AWAITING_SIGNATURES",
            updatedAt: new Date().toISOString()
        };

        const sql = `UPDATE gad_cardano_operations
             SET status = $1, record = $2
             WHERE operation_id = $3
             AND status = 'DRAFT'`;

        const values = [
            updated.status,
            encode(updated),
            operationId
        ];

        if (atomicData) {
            const rows = prepareReservationRows(
                operationId,
                atomicData.selected
            );

            await driver.prepareAtomic(
                sql,
                values,
                rows
            );

            return JSON.parse(encode(updated));
        }

        const changes = await driver.run(sql, values);

        if (changes !== 1) {
            throw new Error("Operation changed concurrently");
        }

        return get(operationId);
    }


    async function prepare(operationId, input) {
        // Legacy offline testing path.
        return prepareInternal(operationId, input);
    }

    async function prepareReserved(operationId, plan) {
        if (!plan || typeof plan !== "object") {
            throw new Error("Transaction plan required");
        }

        const snapshot = structuredClone(plan);

        return prepareInternal(
            operationId,
            snapshot,
            snapshot
        );
    }

    async function addWitness(operationId, {
        expectedSigner,
        witnessCbor,
        authorizeWitness
    }) {
        const signer = normalizeSigners(
            [expectedSigner]
        )[0];

        if (
            typeof witnessCbor !== "string" ||
            witnessCbor.length > 131072 ||
            !/^(?:[a-fA-F0-9]{2})+$/.test(witnessCbor)
        ) {
            throw new Error("Invalid witness CBOR");
        }

        const witness = witnessCbor.toLowerCase();

        function validateMerged(record, merged, expected) {
            if (
                merged.transactionId !== record.expectedTxId
            ) {
                throw new Error("Transaction identity mismatch");
            }

            const actualRequired = normalizeSigners(
                merged.requiredSigners
            );

            if (
                encode(actualRequired) !==
                encode(record.requiredSigners)
            ) {
                throw new Error("Transaction signer mismatch");
            }

            const actualSigned = normalizeSigners(
                merged.signedBy
            );

            if (
                encode(actualSigned) !==
                encode([...expected].sort())
            ) {
                throw new Error("Unexpected witness signer");
            }

            const missing = record.requiredSigners.filter(
                hash => !expected.includes(hash)
            );

            if (
                !Array.isArray(merged.missingSigners) ||
                encode([...merged.missingSigners].sort()) !==
                    encode(missing) ||
                merged.isComplete !== (missing.length === 0)
            ) {
                throw new Error("Invalid signature status");
            }
        }

        // Retry if another authorized signer updates
        // this operation while verification is running.
        for (let attempt = 0; attempt < 5; attempt++) {
            const record = await get(operationId);

            if (!record) {
                throw new Error("Operation not found");
            }

            if (
                !["AWAITING_SIGNATURES",
                  "READY_FOR_SUBMISSION"].includes(record.status)
            ) {
                throw new Error("Operation is not accepting signatures");
            }

            if (!record.requiredSigners.includes(signer)) {
                throw new Error("Signer is not required");
            }

            if (record.atomicPreparation === true) {
                if (
                    typeof authorizeWitness !== "function" ||
                    await authorizeWitness(
                        structuredClone(record),
                        signer
                    ) !== true
                ) {
                    throw new Error(
                        "Transaction authorization required"
                    );
                }
            }

            const existing = record.collectedWitnesses.find(
                item => item.signer === signer
            );

            if (existing) {
                if (existing.witnessCbor === witness) {
                    return record;
                }

                throw new Error("Signer already approved");
            }

            if (record.status !== "AWAITING_SIGNATURES") {
                throw new Error("Signature collection is complete");
            }

            if (record.atomicPreparation === true) {
                const roles = record.signerRoles;

                const registryOperation = [
                    "INITIALIZE_REGISTRY",
                    "REPLACE_SUPERVISOR"
                ].includes(record.operationType);

                const sequence = registryOperation
                    ? [roles.administrator, roles.treasury]
                    : [
                        roles.initiator,
                        roles.supervisor,
                        roles.treasury
                    ];

                if (
                    !record.collectedWitnesses.every(
                        (item, index) =>
                            item.signer === sequence[index]
                    )
                ) {
                    throw new Error(
                        "Invalid stored signing sequence"
                    );
                }

                const nextSigner =
                    sequence[
                        record.collectedWitnesses.length
                    ];

                if (signer !== nextSigner) {
                    throw new Error(
                        "Incorrect signing order"
                    );
                }
            }

            // Verify this witness independently against
            // the stored original transaction.
            const individual =
                await sdk.mergeTransactionWitnesses(
                    record.unsignedTx,
                    [witness]
                );

            validateMerged(record, individual, [signer]);

            if (
                await sdk.getTransactionBodyHash(
                    individual.transactionCbor
                ) !== record.expectedTxId
            ) {
                throw new Error("Merged transaction body changed");
            }

            const collectedWitnesses = [
                ...record.collectedWitnesses,
                {
                    signer,
                    witnessCbor: witness,
                    signedAt: new Date().toISOString()
                }
            ];

            const merged =
                await sdk.mergeTransactionWitnesses(
                    record.unsignedTx,
                    collectedWitnesses.map(
                        item => item.witnessCbor
                    )
                );

            validateMerged(
                record,
                merged,
                collectedWitnesses.map(item => item.signer)
            );

            if (
                await sdk.getTransactionBodyHash(
                    merged.transactionCbor
                ) !== record.expectedTxId
            ) {
                throw new Error("Merged transaction body changed");
            }

            const updated = {
                ...record,
                collectedWitnesses,
                signedTx: merged.transactionCbor,
                missingSigners: merged.missingSigners,
                status: merged.isComplete
                    ? "READY_FOR_SUBMISSION"
                    : "AWAITING_SIGNATURES",
                updatedAt: new Date().toISOString()
            };

            // Recheck authorization before persistence.
            if (
                record.atomicPreparation === true &&
                await authorizeWitness(
                    structuredClone(record),
                    signer
                ) !== true
            ) {
                throw new Error(
                    "Transaction authorization required"
                );
            }

            // Compare the previous complete record.
            // Prevent one request overwriting another.
            const changes = await driver.run(
                `UPDATE gad_cardano_operations
                 SET status = $1, record = $2
                 WHERE operation_id = $3
                 AND status = $4
                 AND record = $5`,
                [
                    updated.status,
                    encode(updated),
                    operationId,
                    record.status,
                    encode(record)
                ]
            );

            if (changes === 1) {
                return get(operationId);
            }
        }

        throw new Error("Concurrent signature update; retry");
    }


    async function transition(record, updates) {
        const updated = {
            ...record,
            ...updates,
            updatedAt: new Date().toISOString()
        };

        const changes = await driver.run(
            `UPDATE gad_cardano_operations
             SET status = $1, record = $2
             WHERE operation_id = $3
             AND status = $4
             AND record = $5`,
            [
                updated.status,
                encode(updated),
                record.operationId,
                record.status,
                encode(record)
            ]
        );

        if (changes !== 1) {
            throw new Error("Operation changed concurrently");
        }

        return updated;
    }

    async function submit(operationId, {
        provider,
        preflight
    } = {}) {
        const record = await get(operationId);

        if (!record) {
            throw new Error("Operation not found");
        }

        if (record.status !== "READY_FOR_SUBMISSION") {
            throw new Error("Operation is not ready for submission");
        }

        if (
            !provider ||
            typeof provider.submitTx !== "function"
        ) {
            throw new Error("Submission provider unavailable");
        }

        if (typeof preflight !== "function") {
            throw new Error("Submission preflight required");
        }

        // Reverify the stored original and signed body.

        if (
            await sdk.getTransactionBodyHash(
                record.unsignedTx
            ) !== record.expectedTxId ||
            await sdk.getTransactionBodyHash(
                record.signedTx
            ) !== record.expectedTxId
        ) {
            throw new Error("Transaction identity mismatch");
        }

        const verified =
            await sdk.verifyRequiredSignatures(
                record.signedTx
            );

        if (
            verified.transactionId !== record.expectedTxId ||
            verified.isComplete !== true ||
            verified.missingSigners.length !== 0
        ) {
            throw new Error("Incomplete transaction authorization");
        }

        if (
            encode(normalizeSigners(verified.requiredSigners)) !==
                encode(record.requiredSigners) ||
            encode(normalizeSigners(verified.signedBy)) !==
                encode(record.requiredSigners)
        ) {
            throw new Error("Transaction signer mismatch");
        }

        // Production preflight must validate reservations,
        // current ledger state, network and authorization.

        if (
            await preflight(structuredClone(record)) !== true
        ) {
            throw new Error("Submission preflight failed");
        }

        // Atomically claim submission before network access.
        // A competing request cannot claim the same operation.

        const claimed = await transition(record, {
            status: "SUBMITTING",
            submissionStartedAt: new Date().toISOString()
        });

        let submittedTxId;

        try {
            submittedTxId =
                await sdk.submitSignedTransaction(
                    provider,
                    claimed.signedTx,
                    claimed.expectedTxId
                );

            if (submittedTxId !== claimed.expectedTxId) {
                throw new Error("Unexpected submitted transaction ID");
            }
        } catch {
            // Preserve the original transaction and inputs.
            // Never automatically rebuild or resubmit.

            return transition(claimed, {
                status: "RECONCILIATION_REQUIRED",
                lastError: "Transaction submission outcome uncertain"
            });
        }

        return transition(claimed, {
            status: "SUBMITTED",
            submittedTxId,
            submittedAt: new Date().toISOString(),
            lastError: null
        });
    }


    async function reconcile(operationId, {
        observeTransaction,
        minimumConfirmations
    } = {}) {
        const record = await get(operationId);

        if (!record) {
            throw new Error("Operation not found");
        }

        if (record.status === "CONFIRMED") {
            return record;
        }

        if (![
            "SUBMITTING",
            "SUBMITTED",
            "RECONCILIATION_REQUIRED"
        ].includes(record.status)) {
            throw new Error("Operation cannot be reconciled");
        }

        if (typeof observeTransaction !== "function") {
            throw new Error("Transaction observer required");
        }

        if (
            !Number.isSafeInteger(minimumConfirmations) ||
            minimumConfirmations < 1
        ) {
            throw new Error("Invalid confirmation requirement");
        }

        // A provider failure does not prove transaction failure.
        const observation = await observeTransaction(
            record.expectedTxId
        );

        let verified;

        try {
            verified = verifyConfirmedOutput(
                record,
                observation,
                minimumConfirmations
            );
        } catch {
            return transition(record, {
                status: "RECONCILIATION_REQUIRED",
                lastError: "Confirmed state verification failed"
            });
        }

        if (verified.pending) {
            return record;
        }

        return transition(record, {
            status: "CONFIRMED",
            submittedTxId: record.expectedTxId,
            confirmedAt: new Date().toISOString(),
            confirmedOutput: verified,
            lastError: null
        });
    }

    async function finalizeConfirmed(operationId, {
        checkApplicationApplied,
        observeTransaction,
        minimumConfirmations
    } = {}) {
        const record = await get(operationId);

        if (!record) {
            throw new Error("Operation not found");
        }

        if (record.atomicPreparation !== true) {
            throw new Error(
                "Atomically prepared operation required"
            );
        }

        // Repeating an already completed finalization
        // must not delete another operation's reservations.

        if (record.status === "APPLIED") {
            return record;
        }

        if (
            record.status !== "CONFIRMED" ||
            !record.confirmedOutput
        ) {
            throw new Error(
                "Confirmed operation required"
            );
        }

        if (
            typeof checkApplicationApplied !== "function" ||
            typeof observeTransaction !== "function"
        ) {
            throw new Error(
                "Trusted finalization dependencies required"
            );
        }

        if (
            !Number.isSafeInteger(minimumConfirmations) ||
            minimumConfirmations < 1
        ) {
            throw new Error(
                "Invalid confirmation requirement"
            );
        }

        // The application must have durably stored
        // this exact operation's confirmed result.

        if (
            await checkApplicationApplied(
                structuredClone(record)
            ) !== true
        ) {
            throw new Error(
                "Application reconciliation incomplete"
            );
        }

        // Reobserve the transaction before unlocking inputs.

        const observation =
            await observeTransaction(
                record.expectedTxId
            );

        const verified = verifyConfirmedOutput(
            record,
            observation,
            minimumConfirmations
        );

        if (verified.pending) {
            throw new Error(
                "Blockchain confirmation unavailable"
            );
        }

        if (
            !isDeepStrictEqual(
                JSON.parse(encode(
                    verified.outputReference
                )),
                record.confirmedOutput.outputReference
            ) ||
            !isDeepStrictEqual(
                JSON.parse(encode(verified.datum)),
                record.confirmedOutput.datum
            )
        ) {
            throw new Error(
                "Confirmed blockchain result changed"
            );
        }

        const actual = selectActualReservations({
            ...record,
            registryReference:
                record.referenceInputs[0]
        });

        const rows = prepareReservationRows(
            operationId,
            actual.selected
        );

        const updated = {
            ...record,
            status: "APPLIED",
            appliedAt: new Date().toISOString(),
            reservationsReleasedAt:
                new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        const sql = `
            UPDATE gad_cardano_operations
            SET status = $1, record = $2
            WHERE operation_id = $3
            AND status = $4
            AND record = $5
        `;

        await driver.prepareAtomic(
            sql,
            [
                updated.status,
                encode(updated),
                operationId,
                record.status,
                encode(record)
            ],
            rows,
            true
        );

        return JSON.parse(encode(updated));
    }

    async function expireReserved(operationId, {
        readStableLedger
    } = {}) {
        const record = await get(operationId);

        if (!record) {
            throw new Error("Operation not found");
        }

        if (record.atomicPreparation !== true) {
            throw new Error(
                "Atomically prepared operation required"
            );
        }

        if (record.status === "EXPIRED") {
            return record;
        }

        // Do not release operations with
        // possible submission outcomes.

        if (![
            "AWAITING_SIGNATURES",
            "READY_FOR_SUBMISSION"
        ].includes(record.status)) {
            throw new Error(
                "Operation cannot use expiration recovery"
            );
        }

        if (typeof readStableLedger !== "function") {
            throw new Error(
                "Trusted stable ledger reader required"
            );
        }

        if (
            await sdk.getTransactionBodyHash(
                record.unsignedTx
            ) !== record.expectedTxId
        ) {
            throw new Error(
                "Transaction identity mismatch"
            );
        }

        const expiry =
            readTransactionExpiry(
                record.unsignedTx
            );

        const actual = selectActualReservations({
            ...record,
            registryReference:
                record.referenceInputs[0]
        });

        // This must be a trusted server-side
        // ledger reader, never client input.

        const observation =
            await readStableLedger({
                transactionId: record.expectedTxId,
                expirySlot: expiry,

                references: actual.selected.map(
                    entry => ({
                        ...entry.reference
                    })
                )
            });

        const expiryProof =
            verifyExpiryObservation({
                record,
                expiry,
                selected: actual.selected,
                observation
            });

        const rows = prepareReservationRows(
            operationId,
            actual.selected
        );

        const updated = {
            ...record,
            status: "EXPIRED",
            expiryProof,
            expiredAt: new Date().toISOString(),
            reservationsReleasedAt:
                new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        // Compare the complete previous record.
        // A concurrent submission or signature
        // update prevents expiration recovery.

        const sql = `
            UPDATE gad_cardano_operations
            SET status = $1, record = $2
            WHERE operation_id = $3
            AND status = $4
            AND record = $5
        `;

        await driver.prepareAtomic(
            sql,
            [
                updated.status,
                encode(updated),
                operationId,
                record.status,
                encode(record)
            ],
            rows,
            true
        );

        return JSON.parse(encode(updated));
    }

    return Object.freeze({
        get,
        createDraft,
        prepare,
        prepareReserved,
        addWitness,
        submit,
        reconcile,
        finalizeConfirmed,
        expireReserved
    });
}

export function createSqliteTransactions(
    db,
    sdk = defaultSdk
) {
    db.exec(schema);
    db.exec(reservationSchema);

    function statement(sql) {
        return db.prepare(sql.replace(/\$\d+/g, "?"));
    }

    return createStore({
        async get(sql, values) {
            return statement(sql).get(...values);
        },
        async run(sql, values) {
            return statement(sql).run(...values).changes;
        },

        prepareAtomic(
            sql, values, rows, release = false
        ) {
            db.exec("BEGIN IMMEDIATE");

            try {
                const changes =
                    statement(sql).run(...values).changes;

                if (changes !== 1) {
                    throw new Error(
                        "Operation changed concurrently"
                    );
                }

                const insert = db.prepare(`
                    INSERT INTO gad_utxo_reservations
                    (tx_hash, output_index, operation_id,
                     purpose, created_at)
                    VALUES (?, ?, ?, ?, ?)
                `);

                if (release) {
                    const remove = db.prepare(`
                        DELETE FROM gad_utxo_reservations
                        WHERE tx_hash = ?
                        AND output_index = ?
                        AND operation_id = ?
                        AND purpose = ?
                    `);

                    for (const row of rows) {
                        const result = remove.run(
                            ...row.slice(0, 4)
                        );

                        if (result.changes !== 1) {
                            throw new Error(
                                "Reservation release mismatch"
                            );
                        }
                    }

                    const remaining = db.prepare(`
                        SELECT 1
                        FROM gad_utxo_reservations
                        WHERE operation_id = ?
                        LIMIT 1
                    `).get(values[2]);

                    if (remaining) {
                        throw new Error(
                            "Unexpected remaining reservation"
                        );
                    }
                } else {
                    for (const row of rows) {
                        insert.run(...row);
                    }
                }

                db.exec("COMMIT");
            } catch (error) {
                db.exec("ROLLBACK");
                throw error;
            }
        }
    }, sdk);
}

export async function createPostgresTransactions(
    pool,
    sdk = defaultSdk
) {
    await pool.query(schema);
    await pool.query(reservationSchema);

    return createStore({
        async get(sql, values) {
            return (await pool.query(sql, values)).rows[0];
        },
        async run(sql, values) {
            return (await pool.query(sql, values)).rowCount;
        },

        async prepareAtomic(
            sql, values, rows, release = false
        ) {
            const client = await pool.connect();
            let discardConnection = false;

            try {
                await client.query("BEGIN");

                const result =
                    await client.query(sql, values);

                if (result.rowCount !== 1) {
                    throw new Error(
                        "Operation changed concurrently"
                    );
                }

                if (release) {
                    for (const row of rows) {
                        const removed =
                            await client.query(`
                                DELETE FROM gad_utxo_reservations
                                WHERE tx_hash = $1
                                AND output_index = $2
                                AND operation_id = $3
                                AND purpose = $4
                            `, row.slice(0, 4));

                        if (removed.rowCount !== 1) {
                            throw new Error(
                                "Reservation release mismatch"
                            );
                        }
                    }

                    const remaining =
                        await client.query(`
                            SELECT 1
                            FROM gad_utxo_reservations
                            WHERE operation_id = $1
                            LIMIT 1
                        `, [values[2]]);

                    if (remaining.rowCount !== 0) {
                        throw new Error(
                            "Unexpected remaining reservation"
                        );
                    }
                } else {
                    for (const row of rows) {
                        await client.query(`
                            INSERT INTO gad_utxo_reservations
                            (tx_hash, output_index, operation_id,
                             purpose, created_at)
                            VALUES ($1, $2, $3, $4, $5)
                        `, row);
                    }
                }

                await client.query("COMMIT");
            } catch (error) {
                try {
                    await client.query("ROLLBACK");
                } catch {
                    discardConnection = true;
                }

                throw error;
            } finally {
                client.release(discardConnection);
            }
        }
    }, sdk);
}
