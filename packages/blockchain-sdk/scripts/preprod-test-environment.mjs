import {
    MeshWallet,
    resolvePaymentKeyHash,
} from "@meshsdk/core";

import {
    createCardanoProvider,
    createTransactionBuilder,
    getTransactionBodyHash,
    mergeTransactionWitnesses,
    submitSignedTransaction,
} from "../dist/index.js";

import {
    Transaction,
} from "@meshsdk/core-cst";

// Test environment configuration

const projectId = process.env.BLOCKFROST_PROJECT_ID;

const mnemonic = process.env.TEST_MNEMONIC
    ?.trim()
    .split(/\s+/);

if (!projectId || !projectId.startsWith("preprod")) {
    throw new Error(
        "A Blockfrost Preprod project ID is required"
    );
}

if (!mnemonic || mnemonic.length !== 24) {
    throw new Error(
        "A 24-word temporary test mnemonic is required"
    );
}

export const provider =
    createCardanoProvider(projectId);

// Create a fresh transaction builder for each transaction.
export function createBuilder() {

    return createTransactionBuilder(
        projectId,
        {
            evaluator: "scalus",
        }
    );
}

// Temporary test wallet roles

const roles = {
    policeAdministrator: 0,
    policeTreasury: 1,
    policeSupervisor: 2,
    policeOfficer: 3,

    gadAdministrator: 4,
    gadTreasury: 5,
    gadSupervisor: 6,
    gadOfficer: 7,
    gadExaminer: 8,

    policeReplacementSupervisor: 9,
};

// Initialize test wallet identities

export async function createTestWallets() {

    const wallets = {};

    for (const [role, keyIndex] of Object.entries(roles)) {

        const wallet = new MeshWallet({
            networkId: 0,
            fetcher: provider,
            submitter: provider,

            key: {
                type: "mnemonic",
                words: mnemonic,
            },

            accountIndex: 0,
            keyIndex,
        });

        await wallet.init();

        const address =
            await wallet.getChangeAddress();

        const keyHash =
            resolvePaymentKeyHash(address);

        wallets[role] = {
            wallet,
            address,
            keyHash,
        };
    }

    // Ensure that every role has a distinct payment key.
    const keyHashes = Object.values(wallets)
        .map(item => item.keyHash);

    if (
        new Set(keyHashes).size !==
        keyHashes.length
    ) {
        throw new Error(
            "Test wallet identities must be distinct"
        );
    }

    return wallets;
}

// Retrieve Treasury funding information

export async function getTreasuryFunding(treasury) {

    const fetchedUtxos =
        await provider.fetchAddressUTxOs(
         treasury.address
        );

    // Exclude locally known spent inputs even if the
    // provider temporarily returns stale UTxO information.
    const utxos = fetchedUtxos.filter(utxo => {

        const key = utxoKey(
            utxo.input.txHash,
            utxo.input.outputIndex
        );

        return !consumedUtxos.has(key);
    });

    // Select an ADA-only UTxO for collateral.
    const collateral = utxos.find(utxo =>
        utxo.output.amount.length === 1 &&
        utxo.output.amount[0].unit === "lovelace" &&
        utxo.output.amount[0].quantity === "10000000"
    );

    if (!collateral) {
        throw new Error(
            "Treasury requires a separate ADA collateral UTxO"
        );
    }

    const fundingUtxos = utxos.filter(utxo =>
        !(
            utxo.input.txHash ===
                collateral.input.txHash &&
            utxo.input.outputIndex ===
                collateral.input.outputIndex
        )
    );

    if (fundingUtxos.length === 0) {
        throw new Error(
            "Treasury requires additional funding UTxOs"
        );
    }

    return {
        treasury: treasury.keyHash,
        changeAddress: treasury.address,
        fundingUtxos,
        collateral,
    };
}

// Multi-wallet transaction signing and submission

export async function signAndSubmit(
    unsignedTx,
    identities
) {
    const transactionId =
        getTransactionBodyHash(unsignedTx);

    console.log("Transaction ID:", transactionId);

    const witnesses = [];

    for (const identity of identities) {

        console.log(
            "Collecting signature:",
            identity.keyHash
        );

        // Return a partial witness set, not a full transaction.
        const witness = await identity.wallet.signTx(
            unsignedTx,
            true,
            false
        );

        witnesses.push(witness);
    }

    const signed = await mergeTransactionWitnesses(
        unsignedTx,
        witnesses
    );

    console.log("Signed by:", signed.signedBy);
    console.log("Missing signers:", signed.missingSigners);

    if (!signed.isComplete) {
        throw new Error(
            "Transaction signatures are incomplete"
        );
    }

    const txId = await submitSignedTransaction(
        provider,
        signed.transactionCbor,
        transactionId
    );

    console.log("Transaction submitted:", txId);

    // Reserve inputs after successful submission so they
    // cannot be reused while awaiting confirmation.
    recordConsumedInputs(unsignedTx);

    return txId;
}

// Wait for blockchain indexing and confirmation

export async function waitForConfirmation(
    txId,
    timeoutMs = 300000
) {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {

        try {
            const info = await provider.fetchTxInfo(txId);

            if (info && info.hash === txId && info.block) {
                console.log("Transaction confirmed:", txId);
                return info;
            }
        } catch {
            // Transaction may not be indexed yet.
        }

        await new Promise(
            resolve => setTimeout(resolve, 5000)
        );
    }

    throw new Error(
        `Confirmation timeout for transaction: ${txId}`
    );
}

// Retrieve the current NFT state with bounded retries.
export async function fetchStateUtxo(
    address,
    assetUnit,
    timeoutMs = 120000,
    expectedTxId
) {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {

        const utxos = await provider.fetchAddressUTxOs(
            address,
            assetUnit
        );

        const matches = utxos.filter(utxo =>
            utxo.output.address === address &&
            utxo.output.amount.some(asset =>
                asset.unit === assetUnit &&
                asset.quantity === "1"
            )
        );

        if (matches.length > 1) {
            throw new Error(
                `Expected one state UTxO, found ${matches.length}`
            );
        }

        if (matches.length === 1) {

            const state = matches[0];

            if (
                !expectedTxId ||
                state.input.txHash === expectedTxId
            ) {
                return state;
            }
        }

        console.log(
            "Expected state UTxO not indexed yet. Retrying..."
        );

        await new Promise(
            resolve => setTimeout(resolve, 5000)
        );
    }

    throw new Error(
        `State UTxO retrieval timeout for asset: ${assetUnit}`
    );
}

// Track regular inputs consumed by successful test transactions.
const consumedUtxos = new Set();

function utxoKey(txHash, outputIndex) {
    return `${txHash.toLowerCase()}#${outputIndex}`;
}

// Record regular transaction inputs only.
// Collateral and reference inputs are not included.
export function recordConsumedInputs(transactionCbor) {

    const transaction = Transaction.fromCbor(
        transactionCbor
    );

    const inputs = transaction.body().inputs().values();

    for (const input of inputs) {

        const key = utxoKey(
            input.transactionId(),
            input.index()
        );

        consumedUtxos.add(key);

        console.log("Consumed input recorded:", key);
    }
}