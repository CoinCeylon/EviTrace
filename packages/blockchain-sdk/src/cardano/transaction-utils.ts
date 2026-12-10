import {
    deserializeAddress,
    type MeshTxBuilder,
    type UTxO,
} from "@meshsdk/core";

import type {
    TransactionFunding,
    VerificationKeyHash,
    OutputReference,
} from "./types.js";

import {
    assertVerificationKeyHash,
    assertOutputReference,
} from "./validation.js";

// UTxO identity utilities
export function getUtxoReference(
    utxo: UTxO
): OutputReference {

    const reference = {
        transactionId: utxo.input.txHash.toLowerCase(),
        outputIndex: utxo.input.outputIndex,
    };

    assertOutputReference(reference);

    return reference;
}

export function isSameOutputReference(
    first: OutputReference,
    second: OutputReference
): boolean {

    return (
        first.transactionId.toLowerCase() ===
            second.transactionId.toLowerCase() &&
        first.outputIndex === second.outputIndex
    );
}

// Treasury ownership validation
export function assertTreasuryAddress(
    address: string,
    treasury: VerificationKeyHash
): void {

    assertVerificationKeyHash(treasury);

    const { pubKeyHash } = deserializeAddress(address);

    if (
        !pubKeyHash ||
        pubKeyHash.toLowerCase() !== treasury.toLowerCase()
    ) {
        throw new Error(
            "Address does not belong to the expected treasury"
        );
    }
}

// Transaction funding validation
export function assertTransactionFunding(
    funding: TransactionFunding
): void {

    assertTreasuryAddress(
        funding.changeAddress,
        funding.treasury
    );

    if (funding.fundingUtxos.length === 0) {
        throw new Error("Treasury funding UTxOs are required");
    }

    const collateralReference =
        getUtxoReference(funding.collateral);

    assertTreasuryAddress(
        funding.collateral.output.address,
        funding.treasury
    );

    // Require ADA-only collateral for the prototype.
    const collateralAssets =
        funding.collateral.output.amount;

    if (
        collateralAssets.length !== 1 ||
        collateralAssets[0].unit !== "lovelace" ||
        BigInt(collateralAssets[0].quantity) <= 0n
    ) {
        throw new Error(
            "Collateral must contain only ADA"
        );
    }

    const seen = new Set<string>();

    for (const utxo of funding.fundingUtxos) {

        assertTreasuryAddress(
            utxo.output.address,
            funding.treasury
        );

        const reference = getUtxoReference(utxo);

        if (
            isSameOutputReference(
                reference,
                collateralReference
            )
        ) {
            throw new Error(
                "Collateral cannot also be a funding input"
            );
        }

        const key =
            `${reference.transactionId}#${reference.outputIndex}`;

        if (seen.has(key)) {
            throw new Error("Duplicate funding UTxO");
        }

        seen.add(key);
    }
}

// Configure transaction funding
export function configureTransactionFunding(
    builder: MeshTxBuilder,
    funding: TransactionFunding
): MeshTxBuilder {

    assertTransactionFunding(funding);

    const collateral = funding.collateral;

    builder.txInCollateral(
        collateral.input.txHash,
        collateral.input.outputIndex,
        collateral.output.amount,
        collateral.output.address
    );

    builder.changeAddress(
        funding.changeAddress
    );

    builder.selectUtxosFrom(
        funding.fundingUtxos
    );

    return builder;
}

// Configure required transaction signers
export function addRequiredSigners(
    builder: MeshTxBuilder,
    signers: VerificationKeyHash[]
): MeshTxBuilder {

    for (const signer of signers) {
        assertVerificationKeyHash(signer);
    }

    const uniqueSigners = new Set(
        signers.map(signer => signer.toLowerCase())
    );

    for (const signer of uniqueSigners) {
        builder.requiredSignerHash(signer);
    }

    return builder;
}

export function assertStateUtxo(
    utxo: UTxO,
    expectedAddress: string,
    expectedAssetUnit: string
): {
    lockedLovelace: bigint;
    inlineDatum: string;
} {
    getUtxoReference(utxo);

    // Verify the canonical smart contract address.
    if (utxo.output.address !== expectedAddress) {
        throw new Error(
            "Invalid state UTxO address"
        );
    }

    const assets = utxo.output.amount;

    // A state UTxO must contain only ADA and its NFT.
    if (assets.length !== 2) {
        throw new Error(
            "State UTxO must contain only ADA and its NFT"
        );
    }

    const ada = assets.find(
        asset => asset.unit === "lovelace"
    );

    const nft = assets.find(
        asset => asset.unit.toLowerCase() ===
            expectedAssetUnit.toLowerCase()
    );

    if (!nft || nft.quantity !== "1") {
        throw new Error(
            "State UTxO must contain exactly one expected NFT"
        );
    }

    if (!ada || BigInt(ada.quantity) <= 0n) {
        throw new Error(
            "State UTxO must contain positive lovelace"
        );
    }

    if (!utxo.output.plutusData) {
        throw new Error(
            "State UTxO must contain an inline datum"
        );
    }

    return {
        lockedLovelace: BigInt(ada.quantity),
        inlineDatum: utxo.output.plutusData,
    };
}