import type {
    InitialAPI,
    ConnectedAPI,
} from "@midnight-ntwrk/dapp-connector-api";

import type {
    MidnightNetworkConfig,
} from "./types.js";

import {
    createMidnightNetworkConfig,
} from "./config.js";

import {
    createLedger9WalletProvider,
} from "@midnight-ntwrk/midnight-js-types";

import type {
    Ledger9WalletProvider,
} from "@midnight-ntwrk/midnight-js-types";

import {
    createLedger9MidnightProvider,
} from "@midnight-ntwrk/midnight-js-types";

import {
    Transaction,
} from "@midnightntwrk/ledger-v9";


export interface ConnectedAuthorizationWallet {

    api: ConnectedAPI;

    networkConfig: MidnightNetworkConfig;

    shieldedAddress: string;

    shieldedCoinPublicKey: string;

    shieldedEncryptionPublicKey: string;

    unshieldedAddress: string;
}


// Connect an externally supplied Midnight wallet.

export async function connectAuthorizationWallet(
    wallet: InitialAPI,

    networkId: string,

    proofServerUrl: string
): Promise<ConnectedAuthorizationWallet> {

    const api = await wallet.connect(networkId);

    const status = await api.getConnectionStatus();

    if (
        status.status !== "connected" ||
        status.networkId !== networkId
    ) {

        throw new Error(
            "Wallet connected to an unexpected network"
        );
    }

    const configuration =
        await api.getConfiguration();

    if (configuration.networkId !== networkId) {

        throw new Error(
            "Wallet network configuration mismatch"
        );
    }

    const shielded =
        await api.getShieldedAddresses();

    const unshielded =
        await api.getUnshieldedAddress();

    const networkConfig =
        createMidnightNetworkConfig({

            networkId: configuration.networkId,

            indexerUrl: configuration.indexerUri,

            indexerWebSocketUrl:
                configuration.indexerWsUri,

            proofServerUrl,
        });

    return {

        api,

        networkConfig,

        shieldedAddress:
            shielded.shieldedAddress,

        shieldedCoinPublicKey:
            shielded.shieldedCoinPublicKey,

        shieldedEncryptionPublicKey:
            shielded.shieldedEncryptionPublicKey,

        unshieldedAddress:
            unshielded.unshieldedAddress,
    };
}


// Check available transaction fee resources.

export async function getAuthorizationWalletDust(
    wallet: ConnectedAuthorizationWallet
) {

    return wallet.api.getDustBalance();
}

// Decoded wallet keys required by the Ledger 9 SDK.

export interface AuthorizationWalletKeys {

    coinPublicKey:
        ReturnType<
            Ledger9WalletProvider["getCoinPublicKey"]
        >;

    encryptionPublicKey:
        ReturnType<
            Ledger9WalletProvider["getEncryptionPublicKey"]
        >;
}


// Convert serialized transaction bytes to hex.

export function transactionBytesToHex(
    bytes: Uint8Array
): string {

    return Array.from(
        bytes,

        byte =>
            byte.toString(16).padStart(2, "0")
    ).join("");
}


// Convert serialized transaction hex to bytes.

export function transactionHexToBytes(
    hex: string
): Uint8Array {

    if (
        hex.length === 0 ||
        hex.length % 2 !== 0 ||
        !/^[0-9a-fA-F]+$/.test(hex)
    ) {

        throw new Error(
            "Invalid serialized transaction hex"
        );
    }

    const bytes = new Uint8Array(
        hex.length / 2
    );

    for (let i = 0; i < bytes.length; i++) {

        bytes[i] = Number.parseInt(
            hex.slice(i * 2, i * 2 + 2),

            16
        );
    }

    return bytes;
}


// Create a Ledger 9 wallet balancing provider.

// Create a Ledger 9 wallet balancing provider.

export function createAuthorizationWalletProvider(
    wallet: ConnectedAuthorizationWallet
) {

    return createLedger9WalletProvider({

        async balanceTx(tx, ttl) {

            console.info(
                "[Midnight] Wallet balancing started"
            );

            if (
                ttl !== undefined &&
                ttl.getTime() <= Date.now()
            ) {

                throw new Error(
                    "Transaction balancing TTL has expired"
                );
            }

            console.info(
                "[Midnight] Checking wallet connection"
            );

            const status =
                await wallet.api.getConnectionStatus();

            if (
                status.status !== "connected" ||

                status.networkId !==
                    wallet.networkConfig.networkId
            ) {

                throw new Error(
                    "Wallet network connection changed"
                );
            }

            console.info(
                "[Midnight] Wallet connection verified"
            );

            const serialized =
                transactionBytesToHex(
                    tx.serialize()
                );

            console.info(
                "[Midnight] Transaction serialized"
            );

            console.info(
                "[Midnight] Requesting 1AM transaction balancing"
            );

            const result =
                await wallet.api
                    .balanceUnsealedTransaction(
                        serialized
                    );

            console.info(
                "[Midnight] 1AM transaction balancing completed"
            );

            const balancedTransaction =
                transactionHexToBytes(
                    result.tx
                );

            console.info(
                "[Midnight] Balanced transaction decoded"
            );

            return balancedTransaction;
        },


        getCoinPublicKey() {

            return wallet.shieldedCoinPublicKey;
        },


        getEncryptionPublicKey() {

            return wallet.shieldedEncryptionPublicKey;
        },
    });
}

// Transaction submission handler required by the SDK.

export type AuthorizationSubmitHandler =
    Parameters<
        typeof createLedger9MidnightProvider
    >[0];


// Wrap an externally implemented submission handler.

export function createAuthorizationMidnightProvider(
    submitTransaction: AuthorizationSubmitHandler
) {

    return createLedger9MidnightProvider(
        submitTransaction
    );
}

// Create a transaction submission provider
// backed by the connected Midnight wallet.

export function createWalletBackedMidnightProvider(
    wallet: ConnectedAuthorizationWallet
) {

    return createLedger9MidnightProvider(
        async (tx) => {

            console.info(
                "[Midnight] Transaction submission started"
            );

            const status =
                await wallet.api.getConnectionStatus();

            if (
                status.status !== "connected" ||
                status.networkId !==
                    wallet.networkConfig.networkId
            ) {

                throw new Error(
                    "Wallet network connection changed"
                );
            }

            console.info(
                "[Midnight] Deserializing finalized transaction"
            );

            const decoded = tx.deserialize({
                v9: Transaction,
            });

            const identifiers =
                decoded.identifiers();

            if (identifiers.length === 0) {

                throw new Error(
                    "Transaction has no identifiers"
                );
            }

            const transactionId = identifiers[0]!;

            const serialized =
                transactionBytesToHex(
                    tx.serialize()
                );

            console.info(
                "[Midnight] Submitting transaction through 1AM"
            );

            await wallet.api.submitTransaction(
                serialized
            );

            console.info(
                "[Midnight] Transaction submitted:",
                transactionId
            );

            return transactionId;
        }
    );
}