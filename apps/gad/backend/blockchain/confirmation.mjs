import {
    deserializeSupervisorRegistryDatum,
    deserializeEvidenceDatum
} from "@evitrace/blockchain-sdk";

import { isDeepStrictEqual } from "node:util";

function normalize(value) {
    return JSON.parse(
        JSON.stringify(value, (_, item) =>
            typeof item === "bigint"
                ? item.toString()
                : item
        )
    );
}

export function verifyConfirmedOutput(
    record,
    observation,
    minimumConfirmations
) {
    if (
        !Number.isSafeInteger(minimumConfirmations) ||
        minimumConfirmations < 1
    ) {
        throw new Error("Invalid confirmation requirement");
    }

    if (observation === null) {
        return { pending: true };
    }

    if (
        !observation ||
        observation.transactionId !== record.expectedTxId
    ) {
        throw new Error("Unexpected confirmed transaction ID");
    }

    if (
        !Number.isSafeInteger(observation.confirmations) ||
        observation.confirmations < 0
    ) {
        throw new Error("Invalid confirmation count");
    }

    if (
        observation.confirmations < minimumConfirmations
    ) {
        return { pending: true };
    }

    if (observation.validContract !== true) {
        throw new Error("Successful script execution not established");
    }

    const expected = record.expectedState;

    if (
        !expected ||
        typeof expected.address !== "string" ||
        !expected.address ||
        typeof expected.assetUnit !== "string" ||
        !/^[a-f0-9]{120}$/.test(expected.assetUnit) ||
        !expected.datum
    ) {
        throw new Error("Incomplete expected state");
    }

    if (!Array.isArray(observation.outputs)) {
        throw new Error("Invalid transaction outputs");
    }

    const matches = observation.outputs.filter(utxo =>
        Array.isArray(utxo.output?.amount) &&
        utxo.output.amount.some(
            asset => asset.unit === expected.assetUnit
        )
    );

    if (matches.length !== 1) {
        throw new Error("Expected unique confirmed state output");
    }

    const utxo = matches[0];

    if (
        utxo.input?.txHash !== record.expectedTxId ||
        !Number.isSafeInteger(utxo.input.outputIndex) ||
        utxo.input.outputIndex < 0
    ) {
        throw new Error("Unexpected confirmed output reference");
    }

    if (utxo.output.address !== expected.address) {
        throw new Error("Incorrect confirmed contract address");
    }

    const assets = utxo.output.amount.filter(
        asset => asset.unit === expected.assetUnit
    );

    if (
        assets.length !== 1 ||
        assets[0].quantity !== "1"
    ) {
        throw new Error("Incorrect confirmed NFT quantity");
    }

    if (
        typeof utxo.output.plutusData !== "string" ||
        !utxo.output.plutusData
    ) {
        throw new Error("Missing confirmed inline datum");
    }

    const isRegistry = [
        "INITIALIZE_REGISTRY",
        "REPLACE_SUPERVISOR"
    ].includes(record.operationType);

    const datum = isRegistry
        ? deserializeSupervisorRegistryDatum(
            utxo.output.plutusData
        )
        : deserializeEvidenceDatum(
            utxo.output.plutusData
        );

    if (
        !isRegistry &&
        datum.assetName !== expected.assetUnit.slice(56)
    ) {
        throw new Error("Confirmed evidence identity mismatch");
    }

    if (
        !isDeepStrictEqual(
            normalize(datum),
            normalize(expected.datum)
        )
    ) {
        throw new Error("Confirmed datum does not match expected state");
    }

    return {
        pending: false,
        confirmations: observation.confirmations,
        outputReference: {
            transactionId: utxo.input.txHash,
            outputIndex: utxo.input.outputIndex
        },
        datum: normalize(datum)
    };
}
