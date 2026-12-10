import type { MeshTxBuilder } from "@meshsdk/core";

// Derive the selector interface from the installed Mesh SDK.
type CoinSelector = NonNullable<
    ConstructorParameters<typeof MeshTxBuilder>[0]
>["selector"];

type RequiredCoinSelector = NonNullable<CoinSelector>;

// Normalize intermediate change addresses before fee
// estimation and Plutus script evaluation.
export function createTreasuryAwareCoinSelector(
    originalSelector: RequiredCoinSelector
): RequiredCoinSelector {

    return {
        async select(
            preselectedUtxos,
            outputs,
            implicitValue,
            utxos,
            changeAddress,
            constraints
        ) {

            return originalSelector.select(
                preselectedUtxos,
                outputs,
                implicitValue,
                utxos,
                changeAddress,
                {
                    ...constraints,

                    async computeMinimumCost(skeleton) {

                        return constraints.computeMinimumCost({
                            ...skeleton,

                            change: skeleton.change.map(
                                output => ({
                                    ...output,
                                    address: changeAddress,
                                })
                            ),
                        });
                    },

                    async maxSizeExceed(skeleton) {

                        return constraints.maxSizeExceed({
                            ...skeleton,

                            change: skeleton.change.map(
                                output => ({
                                    ...output,
                                    address: changeAddress,
                                })
                            ),
                        });
                    },
                }
            );
        },
    };
}