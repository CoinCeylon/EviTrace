const hash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
// Both readers must be trusted backend services. No client-supplied proof status.
export function createHybridReleaseGate({ readCardano, verifyMidnight } = {}) {
    if (typeof readCardano !== "function" || typeof verifyMidnight !== "function")
        throw new Error("Trusted verification services required");
    return async function canIssue({ operationId, reportCommitment }) {
        if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(operationId) || !hash(reportCommitment)) return false;
        const cardano = await readCardano(operationId);
        if (cardano?.operationId !== operationId || cardano.operationType !== "RECORD_REPORT" ||
            cardano.status !== "APPLIED" || !hash(cardano.expectedTxId) ||
            cardano.confirmedOutput?.outputReference?.transactionId !== cardano.expectedTxId ||
            cardano.expectedState?.datum?.reportCommitment !== reportCommitment ||
            cardano.confirmedOutput?.datum?.reportCommitment !== reportCommitment) return false;
        const proof = await verifyMidnight({ operationId, reportCommitment, cardanoTransactionId: cardano.expectedTxId });
        return proof?.verified === true && proof.confirmed === true &&
            proof.operationId === operationId && proof.reportCommitment === reportCommitment &&
            proof.cardanoTransactionId === cardano.expectedTxId;
    };
}
