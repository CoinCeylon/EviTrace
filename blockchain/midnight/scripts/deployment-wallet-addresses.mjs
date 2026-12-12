import {
    deriveDeploymentWalletKeys,
} from "./deployment-wallet-keys.mjs";

import {
    ZswapSecretKeys,
    DustSecretKey,
} from "@midnightntwrk/ledger-v9";

import {
    ShieldedAddress,
    ShieldedCoinPublicKey,
    ShieldedEncryptionPublicKey,
    DustAddress,
    MidnightBech32m,
} from "@midnight-ntwrk/wallet-sdk-address-format";

import {
    createKeystore,
} from "@midnight-ntwrk/wallet-sdk-unshielded-wallet";


const networkId = "preprod";

const seeds = deriveDeploymentWalletKeys();


// Derive shielded wallet keys.

const shieldedKeys =
    ZswapSecretKeys.fromSeed(
        seeds.shieldedSeed
    );


// Construct the shielded public address.

const shieldedAddress = new ShieldedAddress(

    new ShieldedCoinPublicKey(
        Buffer.from(
            shieldedKeys.coinPublicKey,
            "hex"
        )
    ),

    new ShieldedEncryptionPublicKey(
        Buffer.from(
            shieldedKeys.encryptionPublicKey,
            "hex"
        )
    )
);


// Derive the DUST wallet key.

const dustKey =
    DustSecretKey.fromSeed(
        seeds.dustSeed
    );


// Construct the DUST public address.

const dustAddress = new DustAddress(
    dustKey.publicKey
);


// Display public addresses only.

console.log(
    "Network:",
    networkId
);

console.log(
    "Shielded address:",
    MidnightBech32m.encode(
        networkId,
        shieldedAddress
    ).toString()
);

console.log(
    "DUST address:",
    MidnightBech32m.encode(
        networkId,
        dustAddress
    ).toString()
);

// Construct the unshielded wallet identity.

const unshieldedKeystore = createKeystore(
    {
        kind: "schnorr",
        secret: seeds.unshieldedSeed,
    },
    networkId
);

// Display the public NIGHT receiving address.

console.log(
    "Unshielded address:",
    unshieldedKeystore.getBech32Address().toString()
);