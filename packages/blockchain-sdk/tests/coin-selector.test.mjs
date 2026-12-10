import test from "node:test";
import assert from "node:assert/strict";

import {
    createTreasuryAwareCoinSelector,
} from "../dist/cardano/coin-selector.js";

const treasuryAddress = "treasury-address";

function createSkeleton() {

    return {
        newInputs: new Set(),
        newOutputs: new Set(),

        change: [
            {
                address: "temporary-address",
                amount: [
                    {
                        unit: "lovelace",
                        quantity: "5000000",
                    },
                ],
            },
        ],

        fee: 1000000n,
    };
}

// Verify normalization during fee estimation.
test(
    "Normalizes change address before minimum cost evaluation",
    async () => {

        const skeleton = createSkeleton();

        const originalSelector = {
            async select(
                _inputs,
                _outputs,
                _implicit,
                _utxos,
                _changeAddress,
                constraints
            ) {

                return constraints.computeMinimumCost(
                    skeleton
                );
            },
        };

        const selector =
            createTreasuryAwareCoinSelector(
                originalSelector
            );

        const result = await selector.select(
            [],
            [],
            {},
            [],
            treasuryAddress,
            {
                async computeMinimumCost(corrected) {

                    assert.equal(
                        corrected.change[0].address,
                        treasuryAddress
                    );

                    assert.deepEqual(
                        corrected.change[0].amount,
                        skeleton.change[0].amount
                    );

                    assert.equal(
                        corrected.fee,
                        skeleton.fee
                    );

                    return {
                        fee: 300000n,
                        redeemers: [],
                    };
                },
            }
        );

        assert.equal(result.fee, 300000n);

        // Original skeleton must remain unchanged.
        assert.equal(
            skeleton.change[0].address,
            "temporary-address"
        );
    }
);

// Verify normalization during transaction size checks.
test(
    "Normalizes change address before transaction size estimation",
    async () => {

        const skeleton = createSkeleton();

        const originalSelector = {
            async select(
                _inputs,
                _outputs,
                _implicit,
                _utxos,
                _changeAddress,
                constraints
            ) {

                return constraints.maxSizeExceed(
                    skeleton
                );
            },
        };

        const selector =
            createTreasuryAwareCoinSelector(
                originalSelector
            );

        const result = await selector.select(
            [],
            [],
            {},
            [],
            treasuryAddress,
            {
                async maxSizeExceed(corrected) {

                    assert.equal(
                        corrected.change[0].address,
                        treasuryAddress
                    );

                    return false;
                },
            }
        );

        assert.equal(result, false);

        assert.equal(
            skeleton.change[0].address,
            "temporary-address"
        );
    }
);

// Verify multiple change outputs.
test(
    "Normalizes every intermediate change output",
    async () => {

        const skeleton = createSkeleton();

        skeleton.change.push({
            address: "another-temporary-address",
            amount: [
                {
                    unit: "lovelace",
                    quantity: "2000000",
                },
            ],
        });

        const originalSelector = {
            async select(
                _inputs,
                _outputs,
                _implicit,
                _utxos,
                _changeAddress,
                constraints
            ) {

                return constraints.computeMinimumCost(
                    skeleton
                );
            },
        };

        const selector =
            createTreasuryAwareCoinSelector(
                originalSelector
            );

        await selector.select(
            [],
            [],
            {},
            [],
            treasuryAddress,
            {
                async computeMinimumCost(corrected) {

                    assert.equal(
                        corrected.change.length,
                        2
                    );

                    for (const output of corrected.change) {

                        assert.equal(
                            output.address,
                            treasuryAddress
                        );
                    }

                    return {
                        fee: 300000n,
                        redeemers: [],
                    };
                },
            }
        );
    }
);

// Verify that transactions without change remain supported.
test(
    "Supports transaction skeletons without change outputs",
    async () => {

        const skeleton = createSkeleton();

        skeleton.change = [];

        const originalSelector = {
            async select(
                _inputs,
                _outputs,
                _implicit,
                _utxos,
                _changeAddress,
                constraints
            ) {

                return constraints.computeMinimumCost(
                    skeleton
                );
            },
        };

        const selector =
            createTreasuryAwareCoinSelector(
                originalSelector
            );

        await selector.select(
            [],
            [],
            {},
            [],
            treasuryAddress,
            {
                async computeMinimumCost(corrected) {

                    assert.deepEqual(
                        corrected.change,
                        []
                    );

                    return {
                        fee: 300000n,
                        redeemers: [],
                    };
                },
            }
        );
    }
);