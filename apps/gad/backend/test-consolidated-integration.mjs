import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createOperationIndex } from "./blockchain/operation-index.mjs";
import { createSqliteTransactions } from "./blockchain/transactions.mjs";
import { createHybridReleaseGate } from "./blockchain/hybrid-release.mjs";
import { checkReviewLimits } from "./blockchain/review-policy.mjs";
import { getTransactionBodyHash } from "@evitrace/blockchain-sdk";

const key = "11".repeat(28);
test("Persistent operation index filters signer keys and preparation state", t => {
    const db = new DatabaseSync(":memory:"); t.after(() => db.close());
    createSqliteTransactions(db);
    const insert = db.prepare("INSERT INTO gad_cardano_operations VALUES (?, ?, ?)");
    for (const [id, hash, atomicPreparation] of [["MINE", key, true], ["OTHER", "22".repeat(28), true], ["DRAFT", key, false]]) {
        insert.run(id, "AWAITING_SIGNATURES", JSON.stringify({ atomicPreparation, signerRoles: { initiator: hash }, updatedAt: "2026-01-01" }));
    }
    const list = createOperationIndex(db);
    assert.deepEqual(list({grant:{role:"officer",paymentKeyHash:key}}), ["MINE"]);
    assert.deepEqual(list({grant:{role:"treasurer",paymentKeyHash:key}}), []);
    assert.throws(() => list({grant:{role:"recipient",paymentKeyHash:key}}));
});
const reportCommitment = "aa".repeat(32);
const tx = "bb".repeat(32);
const operationId = "REPORT-01";
function hybrid() {
    const cardano = { operationId, operationType: "RECORD_REPORT", status: "APPLIED", expectedTxId: tx,
        expectedState: {datum:{reportCommitment}}, confirmedOutput: { datum:{reportCommitment}, outputReference:{transactionId:tx} } };
    const proof = { verified:true, confirmed:true, operationId, reportCommitment, cardanoTransactionId:tx };
    const gate = createHybridReleaseGate({readCardano:async()=>cardano,verifyMidnight:async()=>proof});
    return {cardano,proof,check:()=>gate({operationId,reportCommitment})};
}
test("Hybrid gate permits matching verified confirmations", async()=>assert.equal(await hybrid().check(),true));
test("Hybrid gate blocks missing Midnight confirmation", async()=>{ const f=hybrid(); f.proof.confirmed=false; assert.equal(await f.check(),false); });
test("Hybrid gate blocks mismatched report commitment", async()=>{ const f=hybrid(); f.proof.reportCommitment="cc".repeat(32); assert.equal(await f.check(),false); });
test("Hybrid gate blocks unfinalized Cardano operation", async()=>{ const f=hybrid(); f.cardano.status="CONFIRMED"; assert.equal(await f.check(),false); });
test("Hybrid gate requires proof tied to same Cardano transaction", async()=>{ const f=hybrid(); f.proof.cardanoTransactionId="cc".repeat(32); assert.equal(await f.check(),false); });
test("Hybrid gate cannot start without a trusted verifier",()=>assert.throws(()=>createHybridReleaseGate({readCardano:()=>null})));

const cbor = "84a5" + "0081825820" + "11".repeat(32) + "00" + "018182581d60" + "22".repeat(28) + "1a001e8480" + "021a00030d40" + "031896" + "08185a" + "a0f5f6";
const address = "addr_test1vq3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygswahgq5";
const treasuryAddress = "addr_test1vqenxvenxvenxvenxvenxvenxvenxvenxvenxvenxvenxvc9myyf9";
async function record() { return {atomicPreparation:true,unsignedTx:cbor,expectedTxId:await getTransactionBodyHash(cbor),expectedState:{address}}; }
test("Fee and output review accepts matching fixture", async()=>assert.equal((await checkReviewLimits(await record(),{maxFeeLovelace:"200000",treasuryAddress})).feeLovelace,"200000"));
test("Fee policy rejects excessive fee", async()=>{ const r=await record(); await assert.rejects(checkReviewLimits(r,{maxFeeLovelace:"199999",treasuryAddress}),/Fee exceeds/); });
test("Output policy rejects absent expected destination", async()=>{ const r=await record(); r.expectedState.address="addr_test1different"; await assert.rejects(checkReviewLimits(r,{maxFeeLovelace:"200000",treasuryAddress}),/contract output/); });
