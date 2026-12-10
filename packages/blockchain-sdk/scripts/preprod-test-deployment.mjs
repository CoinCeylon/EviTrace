import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    getUtxoReference,
} from "../dist/index.js";

import {
    provider,
} from "./preprod-test-environment.mjs";

// Confirmed UTxO preparation transaction.
export const PREPARATION_TX_ID =
    "04372d3ff3c0f94f4cd8ae1f49dbd2a15407ecfec7bc39140ee9fa6f309e6154";

// Locate a prepared ADA-only output.
function findPreparedOutput(
    outputs,
    address,
    lovelace
) {
    const matches = outputs
        .filter(utxo =>
            utxo.input.txHash === PREPARATION_TX_ID &&
            utxo.output.address === address &&
            utxo.output.amount.length === 1 &&
            utxo.output.amount[0].unit === "lovelace" &&
            utxo.output.amount[0].quantity === lovelace
        )
        .sort(
            (a, b) =>
                a.input.outputIndex -
                b.input.outputIndex
        );

    return matches;
}

// Create the shared test deployment configuration

export async function createTestDeployment(wallets) {

    // Retrieve historical outputs from the preparation
    // transaction, including outputs later consumed.
    const outputs = await provider.fetchUTxOs(
        PREPARATION_TX_ID
    );

    const policeSeeds = findPreparedOutput(
        outputs,
        wallets.policeTreasury.address,
        "5000000"
    );

    const gadSeeds = findPreparedOutput(
        outputs,
        wallets.gadTreasury.address,
        "5000000"
    );

    if (
        policeSeeds.length !== 2 ||
        gadSeeds.length !== 1
    ) {
        throw new Error(
            "Unexpected prepared seed UTxOs"
        );
    }

    const policeRegistrySeed =
        getUtxoReference(policeSeeds[0]);

    const policeEvidenceSeed =
        getUtxoReference(policeSeeds[1]);

    const gadRegistrySeed =
        getUtxoReference(gadSeeds[0]);

    const deployment = createCardanoDeploymentConfig({
        network: "preprod",

        institutions: [
            {
                id: "police-a",
                kind: InstitutionKind.Police,

                administrator:
                    wallets.policeAdministrator.keyHash,

                treasury:
                    wallets.policeTreasury.keyHash,

                seed: policeRegistrySeed,
            },
            {
                id: "gad",
                kind: InstitutionKind.GovernmentAnalyst,

                administrator:
                    wallets.gadAdministrator.keyHash,

                treasury:
                    wallets.gadTreasury.keyHash,

                seed: gadRegistrySeed,
            },
        ],
    });

    return {
        deployment,
        policeEvidenceSeed,
    };
}