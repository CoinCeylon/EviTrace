import {
    readFileSync,
} from "node:fs";

import {
    fileURLToPath,
} from "node:url";

import {
    HDWallet,
    Roles,
} from "@midnight-ntwrk/wallet-sdk-hd";


// Load the dedicated deployment wallet seed.

export function loadDeploymentSeed() {

    const seedPath = fileURLToPath(
        new URL(
            "../.deployment-wallet-seed",
            import.meta.url
        )
    );

    const seedHex =
        readFileSync(seedPath, "utf8").trim();

    if (
        seedHex.length === 0 ||
        seedHex.length % 2 !== 0 ||
        !/^[0-9a-fA-F]+$/.test(seedHex)
    ) {

        throw new Error(
            "Invalid deployment wallet seed"
        );
    }

    return new Uint8Array(
        Buffer.from(seedHex, "hex")
    );
}


// Derive a key for a particular wallet role.

function deriveRoleKey(hdWallet, role) {

    const result = hdWallet
        .selectAccount(0)
        .selectRole(role)
        .deriveKeyAt(0);

    if (result.type !== "keyDerived") {

        throw new Error(
            "Wallet role key derivation failed"
        );
    }

    return result.key;
}


// Derive the deployment wallet's component seeds.

export function deriveDeploymentWalletKeys() {

    const seed = loadDeploymentSeed();

    const result = HDWallet.fromSeed(seed);

    if (result.type !== "seedOk") {

        throw new Error(
            "Failed to initialize HD wallet"
        );
    }

    const hdWallet = result.hdWallet;

    return {

        shieldedSeed:
            deriveRoleKey(
                hdWallet,
                Roles.Zswap
            ),

        dustSeed:
            deriveRoleKey(
                hdWallet,
                Roles.Dust
            ),

        unshieldedSeed:
            deriveRoleKey(
                hdWallet,
                Roles.NightExternal
            ),
    };
}