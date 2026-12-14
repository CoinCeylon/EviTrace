import {
    assertTreasuryAddress,
    assertTransactionFunding
} from "@evitrace/blockchain-sdk";

export function referenceKey(reference) {
    const txHash =
        reference?.transactionId ?? reference?.txHash;

    const outputIndex = reference?.outputIndex;

    if (
        typeof txHash !== "string" ||
        !/^[a-fA-F0-9]{64}$/.test(txHash) ||
        !Number.isSafeInteger(outputIndex) ||
        outputIndex < 0
    ) {
        throw new Error("Invalid UTxO reference");
    }

    return `${txHash.toLowerCase()}#${outputIndex}`;
}

export function isAdaOnly(utxo) {
    const amount = utxo?.output?.amount;

    return (
        Array.isArray(amount) &&
        amount.length === 1 &&
        amount[0].unit === "lovelace" &&
        typeof amount[0].quantity === "string" &&
        /^[0-9]+$/.test(amount[0].quantity) &&
        BigInt(amount[0].quantity) > 0n
    );
}

export async function prepareTreasuryFunding(
    provider,
    {
        treasury,
        changeAddress,
        collateralRef,
        excludedRefs = []
    }
) {
    assertTreasuryAddress(changeAddress, treasury);

    const collateralKey = referenceKey(collateralRef);

    const excluded = new Set(
        excludedRefs.map(referenceKey)
    );

    if (excluded.has(collateralKey)) {
        throw new Error("Collateral is reserved");
    }

    const utxos =
        await provider.fetchAddressUTxOs(changeAddress);

    if (!Array.isArray(utxos)) {
        throw new Error("Invalid Treasury provider response");
    }

    const seen = new Set();

    for (const utxo of utxos) {
        const key = referenceKey(utxo.input);

        if (seen.has(key)) {
            throw new Error("Duplicate Treasury UTxO");
        }

        seen.add(key);

        if (utxo.output?.address !== changeAddress) {
            throw new Error("Unexpected Treasury address");
        }

        assertTreasuryAddress(
            utxo.output.address,
            treasury
        );
    }

    const collateral = utxos.find(
        utxo =>
            referenceKey(utxo.input) === collateralKey
    );

    if (!collateral) {
        throw new Error("Collateral UTxO unavailable");
    }

    if (!isAdaOnly(collateral)) {
        throw new Error("Collateral must contain ADA only");
    }

    const fundingUtxos = utxos.filter(utxo => {
        const key = referenceKey(utxo.input);

        return (
            key !== collateralKey &&
            !excluded.has(key) &&
            isAdaOnly(utxo)
        );
    });

    if (fundingUtxos.length === 0) {
        throw new Error("No available Treasury funding");
    }

    const funding = {
        treasury,
        changeAddress,
        fundingUtxos,
        collateral
    };

    assertTransactionFunding(funding, treasury);

    return funding;
}
