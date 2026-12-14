import {
    createTestWallets,
    provider,
} from "./preprod-test-environment.mjs";

import {
    createTestDeployment,
} from "./preprod-test-deployment.mjs";

import {
    deserializeSupervisorRegistryDatum,
} from "../dist/index.js";

const txId =
    "968bf80de06cb01ca9eb06dbb654c7c3ffab8e7c7327e8d6c6274e04f90390ba";

const wallets = await createTestWallets();

const { deployment } =
    await createTestDeployment(wallets);

const institution = deployment.institutions.find(
    item => item.id === "police-a"
);

const registry = institution.registry;

// Inspect confirmed transaction information.
const txInfo = await provider.fetchTxInfo(txId);

console.log("\nTransaction information:");
console.dir(txInfo, { depth: null });

// Inspect expected Registry identity.
console.log("\nExpected Registry address:");
console.log(registry.address);

console.log("\nExpected Registry asset unit:");
console.log(registry.registryAssetUnit);

// Retrieve transaction outputs directly.
const outputs = await provider.fetchUTxOs(txId);

console.log("\nActual transaction outputs:");
console.dir(outputs, { depth: null });

// Query all current UTxOs at the Registry address.
const addressUtxos =
    await provider.fetchAddressUTxOs(
        registry.address
    );

console.log("\nCurrent Registry address UTxOs:");
console.dir(addressUtxos, { depth: null });

// Query using the asset filter.
const assetUtxos =
    await provider.fetchAddressUTxOs(
        registry.address,
        registry.registryAssetUnit
    );

console.log("\nAsset-filtered Registry UTxOs:");
console.dir(assetUtxos, { depth: null });

// Identify the expected NFT in current UTxOs.
const state = addressUtxos.find(utxo =>
    utxo.output.amount.some(asset =>
        asset.unit === registry.registryAssetUnit &&
        asset.quantity === "1"
    )
);

if (!state) {
    console.log("\nRegistry state not found");
    process.exitCode = 1;
} else {
    console.log("\nRegistry NFT found");

    console.log("State UTxO:", state.input);

    if (!state.output.plutusData) {
        throw new Error("Registry inline datum is missing");
    }

    const datum =
        deserializeSupervisorRegistryDatum(
            state.output.plutusData
        );

    console.log("Registry datum:", datum);

    console.log(
        "Supervisor matches:",
        datum.supervisor ===
            wallets.policeSupervisor.keyHash
    );

    console.log(
        "Version matches:",
        datum.version === 0n
    );
}