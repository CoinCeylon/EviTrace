import test from "node:test";
import assert from "node:assert/strict";

import {
    deriveAssetName,
    createEvidenceAssetId,
    toAssetUnit,
    fromAssetUnit,
} from "../dist/index.js";

// Test fixtures
const TRANSACTION_ID = "ab".repeat(32);
const POLICY_ID = "cd".repeat(28);

const SEED = {
    transactionId: TRANSACTION_ID,
    outputIndex: 0,
};

const EXPECTED_ASSET_NAME =
    "25d43aad349bd095ecfccad664d3796580d0a4d7368a16755942107b739dac9c";

const ASSET_ID = {
    policyId: POLICY_ID,
    assetName: EXPECTED_ASSET_NAME,
};

const ASSET_UNIT = POLICY_ID + EXPECTED_ASSET_NAME;

// 1. Cross-language hash compatibility

// Expected values independently verified using Python
// BLAKE2b-256 and the Aiken asset name implementation.
const compatibilityVectors = [
    [
        0,
        "25d43aad349bd095ecfccad664d3796580d0a4d7368a16755942107b739dac9c",
    ],
    [
        1,
        "3f5e80ca994085458f9c44ca4a9ddefdbf590a69e152b64264ddb7c7695135ba",
    ],
    [
        23,
        "10f691a37c0211dccf6a915f665b40a05d706dee4f91f0c9685f4521e343bde8",
    ],
    [
        24,
        "3ddd07517205dd8a745887c33a09da0e4a5d63dca1f151ceeedaeeda0551c52b",
    ],
    [
        255,
        "639a629d06f0b413b380f8226dd6e2e6b5608f182e9cffef61fdf6811961251a",
    ],
    [
        256,
        "20ab148acb22ca5f55ebd0ac17d26c28698fb9d158e8f12675ea21738edcf5a2",
    ],
    [
        65535,
        "27f7259c0243ea9644c15dcf7aaaf6d51d0617e2bae3804035e12d5387bb41a7",
    ],
];

for (const [outputIndex, expected] of compatibilityVectors) {
    test(
        `Match Aiken asset name for output index ${outputIndex}`,
        () => {
            const actual = deriveAssetName({
                transactionId: TRANSACTION_ID,
                outputIndex,
            });

            assert.equal(actual, expected);
        }
    );
}

// 2. Asset name generation and validation
test("Generate deterministic asset names", () => {
    assert.equal(
        deriveAssetName(SEED),
        deriveAssetName(SEED)
    );
});

test("Different transaction IDs produce different asset names", () => {
    const first = deriveAssetName(SEED);

    const second = deriveAssetName({
        ...SEED,
        transactionId: "ff".repeat(32),
    });

    assert.notEqual(first, second);
});

test("Different output indices produce different asset names", () => {
    const first = deriveAssetName(SEED);

    const second = deriveAssetName({
        ...SEED,
        outputIndex: 1,
    });

    assert.notEqual(first, second);
});

test("Normalize uppercase transaction IDs", () => {
    const actual = deriveAssetName({
        ...SEED,
        transactionId: TRANSACTION_ID.toUpperCase(),
    });

    assert.equal(actual, EXPECTED_ASSET_NAME);
});

test("Reject invalid transaction ID", () => {
    assert.throws(() =>
        deriveAssetName({
            ...SEED,
            transactionId: "ab".repeat(31),
        })
    );
});

test("Reject negative output index", () => {
    assert.throws(() =>
        deriveAssetName({
            ...SEED,
            outputIndex: -1,
        })
    );
});

// 3. Complete NFT identity generation (3 tests)
test("Create complete evidence NFT identity", () => {
    const actual = createEvidenceAssetId(
        POLICY_ID,
        SEED
    );

    assert.deepEqual(actual, ASSET_ID);
});

test("Normalize uppercase policy ID", () => {
    const actual = createEvidenceAssetId(
        POLICY_ID.toUpperCase(),
        SEED
    );

    assert.deepEqual(actual, ASSET_ID);
});

test("Reject invalid policy ID during asset identity creation", () => {
    assert.throws(() =>
        createEvidenceAssetId(
            "cd".repeat(27),
            SEED
        )
    );
});

// 4. Asset unit conversion and validation
test("Convert evidence asset identity to asset unit", () => {
    const unit = toAssetUnit(ASSET_ID);

    assert.equal(unit, ASSET_UNIT);
    assert.equal(unit.length, 120);
});

test("Parse asset unit into evidence asset identity", () => {
    assert.deepEqual(
        fromAssetUnit(ASSET_UNIT),
        ASSET_ID
    );
});

test("Round-trip evidence asset identity", () => {
    assert.deepEqual(
        fromAssetUnit(toAssetUnit(ASSET_ID)),
        ASSET_ID
    );
});

test("Normalize uppercase asset unit", () => {
    assert.deepEqual(
        fromAssetUnit(ASSET_UNIT.toUpperCase()),
        ASSET_ID
    );
});

test("Reject invalid policy ID during asset unit conversion", () => {
    assert.throws(() =>
        toAssetUnit({
            ...ASSET_ID,
            policyId: "cd".repeat(27),
        })
    );
});

test("Reject invalid asset name during asset unit conversion", () => {
    assert.throws(() =>
        toAssetUnit({
            ...ASSET_ID,
            assetName: "ab".repeat(31),
        })
    );
});

test("Reject asset unit with invalid length", () => {
    assert.throws(() =>
        fromAssetUnit(ASSET_UNIT.slice(0, -1))
    );
});

test("Reject non-hexadecimal asset unit", () => {
    assert.throws(() =>
        fromAssetUnit("zz" + ASSET_UNIT.slice(2))
    );
});
