import {
    createTestWallets,
    createBuilder,
    provider,
} from "./preprod-test-environment.mjs";

const wallets = await createTestWallets();

const sender = wallets.policeTreasury;
const recipient = wallets.gadTreasury;

// Transfer amount: 40 test ADA
const amount = 40000000n;

// Retrieve available sender UTxOs.
const utxos = await provider.fetchAddressUTxOs(
    sender.address
);

// Calculate available ADA balance.
const balance = utxos.reduce((total, utxo) => {
    const ada = utxo.output.amount.find(
        asset => asset.unit === "lovelace"
    );

    return total + BigInt(ada?.quantity ?? "0");
}, 0n);

console.log("Sender balance:", balance.toString());
console.log("Transfer amount:", amount.toString());

// Preserve sufficient funds for testing and fees.
if (balance < amount + 20000000n) {
    throw new Error(
        "Insufficient Police Treasury balance"
    );
}

// Construct the unsigned transaction.
const builder = createBuilder();

const unsignedTx = await builder
    .setNetwork("preprod")
    .txOut(
        recipient.address,
        [
            {
                unit: "lovelace",
                quantity: amount.toString(),
            },
        ]
    )
    .changeAddress(sender.address)
    .selectUtxosFrom(utxos)
    .complete();

// Sign and return the complete transaction.
const signedTx = await sender.wallet.signTx(
    unsignedTx,
    false,
    true
);

// Submit to Cardano Preprod.
const txId = await provider.submitTx(signedTx);

console.log("Transfer submitted successfully");
console.log("Transaction ID:", txId);