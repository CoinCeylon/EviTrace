import test from "node:test";
import assert from "node:assert/strict";

import {
    prepareTreasuryFunding,
    referenceKey
} from "./blockchain/treasury.mjs";

// Synthetic testnet identity, not a real funded wallet.
const treasury = "11".repeat(28);

const changeAddress =
    "addr_test1vqg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygxrcya6";

const otherAddress =
    "addr_test1vq3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygswahgq5";

function makeUtxo(byte, quantity) {
    return {
        input: {
            txHash: byte.repeat(32),
            outputIndex: 0
        },
        output: {
            address: changeAddress,
            amount: [
                {
                    unit: "lovelace",
                    quantity
                }
            ]
        }
    };
}

function fixture() {
    const regular = makeUtxo("31", "20000000");
    const collateral = makeUtxo("32", "10000000");
    const seed = makeUtxo("33", "5000000");

    const utxos = [regular, collateral, seed];

    const provider = {
        async fetchAddressUTxOs(address) {
            assert.equal(address, changeAddress);
            return utxos;
        }
    };

    const options = {
        treasury,
        changeAddress,
        collateralRef: collateral.input,
        excludedRefs: [seed.input]
    };

    return {
        regular,
        collateral,
        seed,
        utxos,
        provider,
        options
    };
}

test("prepare funding with separate collateral", async () => {
    const f = fixture();

    const result = await prepareTreasuryFunding(
        f.provider,
        f.options
    );

    assert.deepEqual(result.fundingUtxos, [f.regular]);
    assert.deepEqual(result.collateral, f.collateral);
});

test("exclude reserved Registry seed", async () => {
    const f = fixture();

    const result = await prepareTreasuryFunding(
        f.provider,
        f.options
    );

    assert.ok(
        !result.fundingUtxos.some(
            item =>
                referenceKey(item.input) ===
                referenceKey(f.seed.input)
        )
    );
});

test("reject unavailable collateral", async () => {
    const f = fixture();

    f.options.collateralRef = {
        txHash: "ff".repeat(32),
        outputIndex: 0
    };

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /Collateral UTxO unavailable/
    );
});

test("reject reserved collateral", async () => {
    const f = fixture();

    f.options.excludedRefs.push(f.collateral.input);

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /Collateral is reserved/
    );
});

test("reject collateral containing native tokens", async () => {
    const f = fixture();

    f.collateral.output.amount.push({
        unit: "aa".repeat(28) + "bb",
        quantity: "1"
    });

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /Collateral must contain ADA only/
    );
});

test("reject duplicate Treasury UTxOs", async () => {
    const f = fixture();

    f.utxos.push(f.regular);

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /Duplicate Treasury UTxO/
    );
});

test("reject UTxO belonging to another address", async () => {
    const f = fixture();

    f.regular.output.address = otherAddress;

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /Unexpected Treasury address/
    );
});

test("reject incorrect Treasury payment key hash", async () => {
    const f = fixture();

    f.options.treasury = "22".repeat(28);

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options)
    );
});

test("reject when all regular funding is reserved", async () => {
    const f = fixture();

    f.options.excludedRefs.push(f.regular.input);

    await assert.rejects(
        prepareTreasuryFunding(f.provider, f.options),
        /No available Treasury funding/
    );
});

test("exclude token-bearing ordinary funding", async () => {
    const f = fixture();

    const extra = makeUtxo("34", "5000000");

    extra.output.amount.push({
        unit: "aa".repeat(28) + "bb",
        quantity: "1"
    });

    f.utxos.push(extra);

    const result = await prepareTreasuryFunding(
        f.provider,
        f.options
    );

    assert.deepEqual(result.fundingUtxos, [f.regular]);
});

test("reject malformed output reference", () => {
    assert.throws(
        () => referenceKey({
            txHash: "invalid",
            outputIndex: 0
        }),
        /Invalid UTxO reference/
    );
});
