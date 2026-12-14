const fields = Object.freeze({
    admin: "administrator", treasurer: "treasury", supervisor: "supervisor",
    officer: "initiator", examiner: "initiator"
});
export function createOperationIndex(db) {
    return function listOperationIds({ grant }) {
        if (!Object.hasOwn(fields, grant?.role) ||
            !/^[a-f0-9]{56}$/.test(grant?.paymentKeyHash || "")) {
            throw new Error("Verified signing identity required");
        }
        return db.prepare(`SELECT operation_id FROM gad_cardano_operations
            WHERE json_extract(record, '$.atomicPreparation') = 1
            AND json_extract(record, ?) = ?
            ORDER BY json_extract(record, '$.updatedAt') DESC, operation_id DESC
            LIMIT 100`).all('$.signerRoles.' + fields[grant.role], grant.paymentKeyHash)
            .map(row => row.operation_id);
    };
}
