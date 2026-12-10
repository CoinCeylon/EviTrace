import { referenceKey } from "./treasury.mjs";

const schema = `
CREATE TABLE IF NOT EXISTS gad_utxo_reservations (
    tx_hash TEXT NOT NULL,
    output_index INTEGER NOT NULL,
    operation_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (tx_hash, output_index)
);
`;

const purposes = new Set([
    "funding",
    "collateral",
    "registry-seed",
    "registry-state",
    "evidence-state"
]);

function prepareRows(operationId, entries) {
    if (
        typeof operationId !== "string" ||
        !operationId.trim() ||
        operationId.length > 128
    ) {
        throw new Error("Invalid operation ID");
    }

    if (
        !Array.isArray(entries) ||
        entries.length === 0 ||
        entries.length > 100
    ) {
        throw new Error("Invalid reservation entries");
    }

    const seen = new Set();
    const createdAt = new Date().toISOString();

    return entries.map(entry => {
        const key = referenceKey(entry.reference);

        if (seen.has(key)) {
            throw new Error("Duplicate reservation input");
        }

        seen.add(key);

        if (!purposes.has(entry.purpose)) {
            throw new Error("Invalid reservation purpose");
        }

        const [txHash, index] = key.split("#");
        const outputIndex = Number(index);

        if (outputIndex > 2147483647) {
            throw new Error("Invalid output index");
        }

        return [
            txHash,
            outputIndex,
            operationId,
            entry.purpose,
            createdAt
        ];
    });
}

const insertPrefix = `
INSERT INTO gad_utxo_reservations
(tx_hash, output_index, operation_id, purpose, created_at)
VALUES
`;

const selectAll = `
SELECT
    tx_hash AS "txHash",
    output_index AS "outputIndex",
    operation_id AS "operationId",
    purpose,
    created_at AS "createdAt"
FROM gad_utxo_reservations
ORDER BY tx_hash, output_index
`;

export function createSqliteReservations(db) {
    db.exec(schema);

    return Object.freeze({
        async reserve(operationId, entries) {
            const rows = prepareRows(operationId, entries);

            const placeholders = rows
                .map(() => "(?, ?, ?, ?, ?)")
                .join(", ");

            db.prepare(
                insertPrefix + placeholders
            ).run(...rows.flat());
        },

        async list() {
            return db.prepare(selectAll).all();
        },

        async excludedRefs() {
            return db.prepare(`
                SELECT
                    tx_hash AS "txHash",
                    output_index AS "outputIndex"
                FROM gad_utxo_reservations
            `).all();
        }
    });
}

export async function createPostgresReservations(pool) {
    await pool.query(schema);

    return Object.freeze({
        async reserve(operationId, entries) {
            const rows = prepareRows(operationId, entries);

            let parameter = 0;

            const placeholders = rows.map(() =>
                "(" +
                Array.from(
                    { length: 5 },
                    () => "$" + (++parameter)
                ).join(", ") +
                ")"
            ).join(", ");

            await pool.query(
                insertPrefix + placeholders,
                rows.flat()
            );
        },

        async list() {
            return (await pool.query(selectAll)).rows;
        },

        async excludedRefs() {
            return (await pool.query(`
                SELECT
                    tx_hash AS "txHash",
                    output_index AS "outputIndex"
                FROM gad_utxo_reservations
            `)).rows;
        }
    });
}

export { schema, prepareRows };
