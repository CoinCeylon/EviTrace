import { createTransactionReview } from "./transaction-review.mjs";

function amount(value) {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value))
        throw new Error("Invalid lovelace amount");
    return BigInt(value);
}

export async function checkReviewLimits(record, { maxFeeLovelace, treasuryAddress } = {}) {
    const limit = amount(maxFeeLovelace);
    if (limit <= 0n || typeof treasuryAddress !== "string" || !treasuryAddress.startsWith("addr_test1"))
        throw new Error("Trusted review limits required");
    const expected = record?.expectedState;
    if (typeof expected?.address !== "string" || expected.address === treasuryAddress ||
        !expected.address.startsWith("addr_test1")) throw new Error("Expected contract destination required");
    const review = await createTransactionReview(record);
    const body = review.transactionBody;
    if (amount(review.feeLovelace) > limit) throw new Error("Fee exceeds approved limit");
    if (!Array.isArray(body.outputs) || body.outputs.length === 0)
        throw new Error("Transaction outputs required");
    const state = body.outputs.filter(out => out.address === expected.address);
    if (state.length !== 1) throw new Error("Expected exactly one contract output");
    for (const out of body.outputs) {
        if (![expected.address, treasuryAddress].includes(out.address))
            throw new Error("Unexpected output destination");
        if (amount(out.value?.coins) <= 0n) throw new Error("Invalid output value");
        if (out.address === treasuryAddress && out.value.assets != null &&
            (!Array.isArray(out.value.assets.entries) || out.value.assets.entries.length !== 0))
            throw new Error("Treasury change must be ADA only");
    }
    if (body.collateralReturn && body.collateralReturn.address !== treasuryAddress)
        throw new Error("Unexpected collateral return destination");
    return review;
}
