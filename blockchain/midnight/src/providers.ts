import {
    indexerPublicDataProvider,
} from "@midnight-ntwrk/midnight-js-indexer-public-data-provider";

import {
    levelPrivateStateProvider,
} from "@midnight-ntwrk/midnight-js-level-private-state-provider";

import type {
    AuthorizationPrivateState,
    MidnightNetworkConfig,
} from "./types.js";

import {
    createMidnightNetworkConfig,
} from "./config.js";

import {
    httpClientProofProvider,
} from "@midnight-ntwrk/midnight-js-http-client-proof-provider";

import type {
    ZKConfigProvider,
    ZKConfigRegistry,
} from "@midnight-ntwrk/midnight-js-types";

import type {
    MidnightProviders,
    WalletProvider,
    MidnightProvider,
} from "@midnight-ntwrk/midnight-js-types";


export type AuthorizationCircuitId =
    | "updateCredentialRoot"
    | "proveInitiation"
    | "proveApproval";


// Create the public blockchain data provider.

export function createAuthorizationPublicDataProvider(
    networkConfig: MidnightNetworkConfig
) {

    const config =
        createMidnightNetworkConfig(networkConfig);

    return indexerPublicDataProvider({

        queryURL: config.indexerUrl,

        subscriptionURL:
            config.indexerWebSocketUrl,
    });
}


// Configuration for account-scoped private storage.

export interface AuthorizationStorageConfig {

    accountId: string;

    databaseName: string;

    passwordProvider:
        () => string | Promise<string>;
}


// Create encrypted, account-scoped private storage.

export function createAuthorizationPrivateStateProvider(
    config: AuthorizationStorageConfig
) {

    if (!config.accountId.trim()) {

        throw new Error(
            "Private storage account ID is required"
        );
    }

    if (!config.databaseName.trim()) {

        throw new Error(
            "Private storage database name is required"
        );
    }

    return levelPrivateStateProvider<
        string,
        AuthorizationPrivateState
    >({

        accountId: config.accountId,

        midnightDbName: config.databaseName,

        privateStoragePasswordProvider:
            config.passwordProvider,
    });
}

// Create the transaction-level proof provider.

export function createAuthorizationProofProvider(
    networkConfig: MidnightNetworkConfig,

    zkConfigProvider:
        | ZKConfigProvider<AuthorizationCircuitId>
        | ZKConfigRegistry
) {

    const config =
        createMidnightNetworkConfig(networkConfig);

    return httpClientProofProvider({

        url: config.proofServerUrl,

        zkConfigProvider,
    });
}

// Complete provider collection for the authorization contract.

export type AuthorizationProviders = MidnightProviders<
    AuthorizationCircuitId,
    string,
    AuthorizationPrivateState
>;


// Configuration required to assemble all providers.

export interface AuthorizationProviderOptions {

    network: MidnightNetworkConfig;

    storage: AuthorizationStorageConfig;

    zkConfigProvider:
        ZKConfigProvider<AuthorizationCircuitId>;

    walletProvider: WalletProvider;

    midnightProvider: MidnightProvider;

    ttlSeconds?: number;
}


// Assemble the complete Midnight provider collection.

export function createAuthorizationProviders(
    options: AuthorizationProviderOptions
): AuthorizationProviders {

    const network =
        createMidnightNetworkConfig(
            options.network
        );

    const ttlSeconds =
        options.ttlSeconds ?? 1800;

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds <= 0
    ) {

        throw new Error(
            "Transaction TTL must be a positive integer"
        );
    }

    const proofProvider =
        createAuthorizationProofProvider(
            network,
            options.zkConfigProvider
        );

    if (
        !proofProvider.supportedEras.includes("v9") ||

        !options.walletProvider
            .supportedEras.includes("v9") ||

        !options.midnightProvider
            .supportedEras.includes("v9")
    ) {

        throw new Error(
            "All transaction providers must support Ledger 9"
        );
    }

    return {

        privateStateProvider:
            createAuthorizationPrivateStateProvider(
                options.storage
            ),

        publicDataProvider:
            createAuthorizationPublicDataProvider(
                network
            ),

        zkConfigProvider:
            options.zkConfigProvider,

        proofProvider,

        walletProvider:
            options.walletProvider,

        midnightProvider:
            options.midnightProvider,

        config: {

            networkId: network.networkId,

            ttlSeconds,
        },
    };
}