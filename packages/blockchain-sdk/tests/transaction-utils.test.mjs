import test from "node:test";
import assert from "node:assert/strict";

import {
    getUtxoReference,
    isSameOutputReference,
    assertTreasuryAddress,
    assertTransactionFunding,
    configureTransactionFunding,
    addRequiredSigners,
} from "../dist/index.js";

import {
    serializeAddressObj,
    pubKeyAddress,
    MeshTxBuilder,
} from "@meshsdk/core";

// Dummy public wallet identities
const TREASURY = "aa".repeat(28);
const OTHER_WALLET = "bb".repeat(28);

function createAddress(keyHash) {
    return serializeAddressObj(
        pubKeyAddress(keyHash),
        0
    );
}

// Create a synthetic UTxO for local testing.
function createUtxo(
    txHash,
    outputIndex,
    address,
    quantity = "10000000"
) {
    return {
        input: {
            txHash,
            outputIndex,
        },
        output: {
            address,
            amount: [
                {
                    unit: "lovelace",
                    quantity,
                },
            ],
        },
    };
}

// Create a valid funding configuration.
function createFunding() {
    const address = createAddress(TREASURY);

    return {
        treasury: TREASURY,
        changeAddress: address,
        fundingUtxos: [
            createUtxo(
                "11".repeat(32),
                0,
                address
            ),
        ],
        collateral: createUtxo(
            "22".repeat(32),
            0,
            address,
            "5000000"
        ),
    };
}

test("Extract UTxO output reference", () => {
    const funding = createFunding();

    const reference = getUtxoReference(
        funding.fundingUtxos[0]
    );

    assert.deepEqual(reference, {
        transactionId: "11".repeat(32),
        outputIndex: 0,
    });
});

test("Compare output references correctly", () => {
    const first = {
        transactionId: "ab".repeat(32),
        outputIndex: 0,
    };

    const second = {
        transactionId: "AB".repeat(32),
        outputIndex: 0,
    };

    assert.equal(
        isSameOutputReference(first, second),
        true
    );

    second.outputIndex = 1;

    assert.equal(
        isSameOutputReference(first, second),
        false
    );
});

test("Accept correct treasury address", () => {
    assert.doesNotThrow(() =>
        assertTreasuryAddress(
            createAddress(TREASURY),
            TREASURY
        )
    );
});

test("Reject address belonging to another wallet", () => {
    assert.throws(
        () => assertTreasuryAddress(
            createAddress(OTHER_WALLET),
            TREASURY
        ),
        /Address does not belong to the expected treasury/
    );
});

test("Accept valid transaction funding", () => {
    assert.doesNotThrow(() =>
        assertTransactionFunding(createFunding())
    );
});

test("Reject empty funding UTxOs", () => {
    const funding = createFunding();

    funding.fundingUtxos = [];

    assert.throws(
        () => assertTransactionFunding(funding),
        /Treasury funding UTxOs are required/
    );
});

test("Reject funding UTxOs owned by another wallet", () => {
    const funding = createFunding();

    funding.fundingUtxos[0].output.address =
        createAddress(OTHER_WALLET);

    assert.throws(
        () => assertTransactionFunding(funding),
        /Address does not belong to the expected treasury/
    );
});

test("Reject collateral reused as funding", () => {
    const funding = createFunding();

    funding.fundingUtxos.push(funding.collateral);

    assert.throws(
        () => assertTransactionFunding(funding),
        /Collateral cannot also be a funding input/
    );
});

test("Reject duplicate funding UTxOs", () => {
    const funding = createFunding();

    funding.fundingUtxos.push(
        funding.fundingUtxos[0]
    );

    assert.throws(
        () => assertTransactionFunding(funding),
        /Duplicate funding UTxO/
    );
});

test("Reject collateral containing native tokens", () => {
    const funding = createFunding();

    funding.collateral.output.amount.push({
        unit: "cc".repeat(28) + "dd".repeat(32),
        quantity: "1",
    });

    assert.throws(
        () => assertTransactionFunding(funding),
        /Collateral must contain only ADA/
    );
});

test("Configure transaction funding successfully", () => {
    const builder = new MeshTxBuilder();

    const result = configureTransactionFunding(
        builder,
        createFunding()
    );

    assert.equal(result, builder);
});

test("Configure required signers successfully", () => {
    const builder = new MeshTxBuilder();

    const result = addRequiredSigners(
        builder,
        [TREASURY, OTHER_WALLET]
    );

    assert.equal(result, builder);
});

test("Reject invalid signer key hash", () => {
    const builder = new MeshTxBuilder();

    assert.throws(() =>
        addRequiredSigners(builder, ["abcd"])
    );
});