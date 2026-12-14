import "./style.css";

import type {
    InitialAPI,
} from "@midnight-ntwrk/dapp-connector-api";

import {
    connectAuthorizationWallet,
    getAuthorizationWalletDust,
} from "../dist/wallet-adapter.js";

import type {
    ConnectedAuthorizationWallet,
} from "../dist/wallet-adapter.js";

import {
    createAuthorizationBrowserZkConfigProvider,
    verifyAuthorizationArtifacts,
} from "../dist/browser-providers.js";

import {
    createAuthorizationProviders,
} from "../dist/providers.js";

import type {
    AuthorizationProviders,
} from "../dist/providers.js";

import {
    createAuthorizationWalletProvider,
    createWalletBackedMidnightProvider,
    transactionBytesToHex,
    transactionHexToBytes,
} from "../dist/wallet-adapter.js";

import {
    deployAuthorizationContract,
} from "../dist/deployment.js";

declare global {

    interface Window {

        midnight?: Record<string, InitialAPI>;
    }
}


const connectButton =
    document.querySelector<HTMLButtonElement>(
        "#connect-wallet"
    )!;

const deployButton =
    document.querySelector<HTMLButtonElement>(
        "#deploy-contract"
    )!;

const walletStatus =
    document.querySelector<HTMLParagraphElement>(
        "#wallet-status"
    )!;

const logs =
    document.querySelector<HTMLPreElement>(
        "#logs"
    )!;

const initializeButton =
    document.querySelector<HTMLButtonElement>(
        "#initialize-providers"
    )!;

const generateSecretButton =
    document.querySelector<HTMLButtonElement>(
        "#generate-secret"
    )!;

const passwordInput =
    document.querySelector<HTMLInputElement>(
        "#storage-password"
    )!;

const secretInput =
    document.querySelector<HTMLInputElement>(
        "#administrator-secret"
    )!;

const rootInput =
    document.querySelector<HTMLInputElement>(
        "#credential-root"
    )!;

const backupConfirmed =
    document.querySelector<HTMLInputElement>(
        "#backup-confirmed"
    )!;

const contractAddress =
    document.querySelector<HTMLParagraphElement>(
        "#contract-address"
    )!;


let connectedWallet:
    ConnectedAuthorizationWallet | undefined;

let deploymentProviders:
    AuthorizationProviders | undefined;

let deploymentInProgress = false;


// Display non-sensitive execution logs.

function log(message: string): void {

    logs.textContent +=

        `\n[${new Date().toLocaleTimeString()}] ${message}`;
}


// Connect to the browser wallet.

connectButton.addEventListener("click", async () => {

    connectButton.disabled = true;

    deploymentProviders = undefined;

    deployButton.disabled = true;

    initializeButton.disabled = true;

    try {

        const wallet = window.midnight?.["1am"];

        if (!wallet) {

            throw new Error(
                "1AM Wallet extension not detected"
            );
        }

        log("Connecting to Midnight Preprod...");

        connectedWallet =
            await connectAuthorizationWallet(

                wallet,

                "preprod",

                "http://127.0.0.1:6300"
            );

        const dust =
            await getAuthorizationWalletDust(
                connectedWallet
            );

        walletStatus.textContent =
            "Connected to Midnight Preprod";

        log("Wallet connected successfully.");

        log(`Wallet API: ${wallet.apiVersion}`);

        log(`DUST balance: ${dust.balance.toString()}`);

        log("Wallet network verified.");

        log("Deployment provider setup pending.");

        initializeButton.disabled = false;

        log("Wallet ready for provider initialization.");

    } catch {

        connectedWallet = undefined;

        walletStatus.textContent =
            "Connection failed";

        log("Wallet connection failed.");

    } finally {

        connectButton.disabled = false;
    }
});


// Deployment will be enabled after provider initialization.

deployButton.disabled = true;

generateSecretButton.addEventListener("click", () => {

    const secret = crypto.getRandomValues(
        new Uint8Array(32)
    );

    secretInput.value =
        transactionBytesToHex(secret);

    backupConfirmed.checked = false;

    log("Administrator secret generated.");

    log(
        "Securely back up the secret before deployment."
    );
});

function logSafeError(
    action: string,
    error: unknown
): void {

    const name =
        error instanceof Error
            ? error.name
            : "UnknownError";

    const rawMessage =
        error instanceof Error
            ? error.message
            : "Unexpected failure";

    const safeMessage = rawMessage

        .replace(
            /https?:\/\/[^\s"'<>]+/gi,
            "[URL REDACTED]"
        )

        .replace(
            /wss?:\/\/[^\s"'<>]+/gi,
            "[URL REDACTED]"
        )

        .replace(
            /[0-9a-fA-F]{64,}/g,
            "[HEX REDACTED]"
        );

    log(`${action}: ${name}: ${safeMessage}`);
}

initializeButton.addEventListener("click", async () => {

    initializeButton.disabled = true;

    connectButton.disabled = true;

    deployButton.disabled = true;

    deploymentProviders = undefined;

    try {

        if (!connectedWallet) {

            throw new Error(
                "Connect the wallet first"
            );
        }

        if (passwordInput.value.length < 16) {

            throw new Error(
                "Storage password must have at least 16 characters"
            );
        }

        const storagePassword =
            passwordInput.value;

        const artifactBaseUrl = new URL(

            "/private-authorization/",

            window.location.origin

        ).toString();

        log("Initializing browser ZK provider...");

        const zkConfigProvider =
            createAuthorizationBrowserZkConfigProvider(
                artifactBaseUrl
            );

        log("Verifying compiled ZK artifacts...");

        const artifacts =
            await verifyAuthorizationArtifacts(
                zkConfigProvider
            );

        log(
            `Artifact runtime: ${artifacts.runtimeVersion}`
        );

        for (
            const circuit of artifacts.verifiedCircuits
        ) {

            log(`Verified artifacts: ${circuit}`);
        }

        log("Initializing wallet provider...");

        const walletProvider =
            createAuthorizationWalletProvider(
                connectedWallet
            );

        log("Initializing Midnight provider...");

        const midnightProvider =
            createWalletBackedMidnightProvider(
                connectedWallet
            );

        log("Assembling deployment providers...");

        deploymentProviders =
            createAuthorizationProviders({

                network:
                    connectedWallet.networkConfig,

                storage: {

                    accountId:
                        connectedWallet
                            .shieldedCoinPublicKey,

                    databaseName:
                        "evitrace-midnight-preprod",

                    passwordProvider:
                        async () => storagePassword,
                },

                zkConfigProvider,

                walletProvider,

                midnightProvider,

                ttlSeconds: 1800,
            });

        log("All deployment providers initialized.");

        deployButton.disabled = false;

    } catch (error) {

        deploymentProviders = undefined;

        logSafeError(
            "Provider initialization failed",
            error
        );

    } finally {

        initializeButton.disabled = false;

        connectButton.disabled = false;
    }
});

deployButton.addEventListener("click", async () => {

    if (deploymentInProgress) {

        return;
    }

    deploymentInProgress = true;

    deployButton.disabled = true;

    connectButton.disabled = true;

    initializeButton.disabled = true;

    generateSecretButton.disabled = true;

    try {

        if (!deploymentProviders) {

            throw new Error(
                "Initialize deployment providers first"
            );
        }

        if (!backupConfirmed.checked) {

            throw new Error(
                "Confirm the administrator backup first"
            );
        }

        const administratorSecret =
            transactionHexToBytes(
                secretInput.value.trim()
            );

        if (administratorSecret.length !== 32) {

            throw new Error(
                "Administrator secret must contain 32 bytes"
            );
        }

        const rootValue =
            rootInput.value.trim();

        if (!/^[0-9]+$/.test(rootValue)) {

            throw new Error(
                "A valid decimal Merkle root is required"
            );
        }

        const initialCredentialRoot = {

            field: BigInt(rootValue),
        };

        log("Preparing contract deployment...");

        const deployed =
            await deployAuthorizationContract(

                deploymentProviders,

                {

                    administratorSecret,

                    initialCredentialRoot,

                    privateStateId:
                        "evitrace-authorization-admin",

                    artifactPath:
                        "/private-authorization/",
                }
            );

        contractAddress.textContent =
            deployed.contractAddress;

        log("Contract deployment completed.");

        log(
            `Contract address: ${deployed.contractAddress}`
        );

        secretInput.value = "";

        log(
            "Preserve the private state store and maintenance key."
        );

    } catch (error) {

        logSafeError(
            "Deployment failed",
            error
        );

        log(
            "Check wallet history before retrying deployment."
        );

    } finally {

        deploymentInProgress = false;

        connectButton.disabled = false;

        initializeButton.disabled = false;

        generateSecretButton.disabled = false;
    }
});