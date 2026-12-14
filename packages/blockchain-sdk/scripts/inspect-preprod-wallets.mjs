import {
    createTestWallets,
    provider,
} from "./preprod-test-environment.mjs";

const wallets = await createTestWallets();

console.log("\nPreprod test wallet identities:\n");

for (const [role, identity] of Object.entries(wallets)) {

    console.log(`Role: ${role}`);
    console.log(`Address: ${identity.address}`);
    console.log(`Payment key hash: ${identity.keyHash}`);
    console.log();
}

for (const role of [
    "policeTreasury",
    "gadTreasury",
]) {

    const identity = wallets[role];

    const utxos =
        await provider.fetchAddressUTxOs(
            identity.address
        );

    let balance = 0n;

    for (const utxo of utxos) {
        for (const asset of utxo.output.amount) {
            if (asset.unit === "lovelace") {
                balance += BigInt(asset.quantity);
            }
        }
    }

    console.log(`Treasury: ${role}`);
    console.log(`Balance: ${balance} lovelace`);
    console.log(`UTxO count: ${utxos.length}`);
    console.log();
}