import {
    createTestWallets,
    createBuilder,
    provider,
} from "./preprod-test-environment.mjs";

const wallets = await createTestWallets();

const police = wallets.policeTreasury;
const gad = wallets.gadTreasury;

// Retrieve existing Treasury UTxOs.
const policeUtxos =
    await provider.fetchAddressUTxOs(
        police.address
    );

const gadUtxos =
    await provider.fetchAddressUTxOs(
        gad.address
    );

// Prevent accidental repeated preparation.
if (
    policeUtxos.length !== 1 ||
    gadUtxos.length !== 1
) {
    throw new Error(
        "Unexpected Treasury UTxO counts. Inspect before continuing."
    );
}

const outputs = [
    // Police Treasury outputs
    {
        role: "Police collateral",
        address: police.address,
        lovelace: 10000000n,
    },
    {
        role: "Police Registry seed",
        address: police.address,
        lovelace: 5000000n,
    },
    {
        role: "Police Evidence seed",
        address: police.address,
        lovelace: 5000000n,
    },
    {
        role: "Police operational funding",
        address: police.address,
        lovelace: 100000000n,
    },

    // GAD Treasury outputs
    {
        role: "GAD collateral",
        address: gad.address,
        lovelace: 10000000n,
    },
    {
        role: "GAD Registry seed",
        address: gad.address,
        lovelace: 5000000n,
    },
    {
        role: "GAD operational funding",
        address: gad.address,
        lovelace: 145000000n,
    },
];

// Calculate required funding.
const totalOutput = outputs.reduce(
    (total, output) => total + output.lovelace,
    0n
);

const availableBalance = policeUtxos.reduce(
    (total, utxo) => {
        const ada = utxo.output.amount.find(
            asset => asset.unit === "lovelace"
        );

        return total + BigInt(ada?.quantity ?? "0");
    },
    0n
);

if (availableBalance < totalOutput + 2000000n) {
    throw new Error(
        "Insufficient funds for UTxO preparation"
    );
}

const builder = createBuilder();

builder.setNetwork("preprod");

// Create separate UTxOs.
for (const output of outputs) {

    builder.txOut(
        output.address,
        [
            {
                unit: "lovelace",
                quantity: output.lovelace.toString(),
            },
        ]
    );

    console.log(
        `Preparing ${output.role}: ` +
        `${output.lovelace} lovelace`
    );
}

// Return remaining funds to Police Treasury.
builder
    .changeAddress(police.address)
    .selectUtxosFrom(policeUtxos);

const unsignedTx = await builder.complete();

// Sign with Police Treasury.
const signedTx = await police.wallet.signTx(
    unsignedTx,
    false,
    true
);

// Submit the preparation transaction.
const txId = await provider.submitTx(signedTx);

console.log("\nUTxO preparation submitted");
console.log("Transaction ID:", txId);