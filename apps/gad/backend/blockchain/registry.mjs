import {
    buildInitializeSupervisorRegistryTx,
    buildUpdateSupervisorTx
} from "@evitrace/blockchain-sdk";

import { fetchRegistryState } from "./state.mjs";
import { referenceKey } from "./treasury.mjs";

function requireThat(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

export async function buildGadRegistryOperation({
    adapter,
    deployment,
    funding,
    operationType,
    administrator,
    newSupervisor,
    expectedRegistryRef,
    lockedLovelace
}) {
    requireThat(
        [
            "INITIALIZE_REGISTRY",
            "REPLACE_SUPERVISOR"
        ].includes(operationType),
        "Unsupported Registry operation"
    );

    const gad = deployment.institutions.find(
        item => item.id === "gad"
    );

    requireThat(gad, "GAD institution unavailable");

    requireThat(
        administrator === gad.administrator,
        "Incorrect institutional administrator"
    );

    requireThat(
        funding.treasury === gad.institution.treasury,
        "Incorrect institutional Treasury"
    );

    requireThat(
        typeof newSupervisor === "string" &&
        /^[a-f0-9]{56}$/.test(newSupervisor),
        "Invalid Supervisor payment key hash"
    );

    const initializing =
        operationType === "INITIALIZE_REGISTRY";

    const seedKey = referenceKey(gad.seed);

    const reservationEntries = [
        ...funding.fundingUtxos.map(utxo => ({
            reference: utxo.input,
            purpose:
                referenceKey(utxo.input) === seedKey
                    ? "registry-seed"
                    : "funding"
        })),

        {
            reference: funding.collateral.input,
            purpose: "collateral"
        }
    ];

    const fundingKeys = funding.fundingUtxos.map(
        utxo => referenceKey(utxo.input)
    );

    requireThat(
        referenceKey(funding.collateral.input) !== seedKey,
        "Registry seed cannot be collateral"
    );

    let result;
    let expectedDatum;
    let previousDatum = null;

    if (initializing) {
        requireThat(
            fundingKeys.includes(seedKey),
            "Registry seed missing from funding"
        );

        requireThat(
            typeof lockedLovelace === "bigint" &&
            lockedLovelace > 0n,
            "Positive Registry locked lovelace required"
        );

        const existing =
            await adapter.provider.fetchAddressUTxOs(
                gad.registry.address,
                gad.registry.registryAssetUnit
            );

        requireThat(
            Array.isArray(existing),
            "Invalid Registry provider response"
        );

        requireThat(
            existing.length === 0,
            "Supervisor Registry already exists"
        );

        result =
            await buildInitializeSupervisorRegistryTx(
                adapter.createBuilder(),
                {
                    institution: gad,
                    funding,
                    initialSupervisor: newSupervisor,
                    lockedLovelace
                }
            );

        expectedDatum = {
            supervisor: newSupervisor,
            version: 0n
        };

    } else {
        requireThat(
            !fundingKeys.includes(seedKey),
            "Registry seed cannot fund replacement"
        );

        const registry = await fetchRegistryState(
            adapter.provider,
            deployment
        );

        requireThat(
            referenceKey(registry.utxo.input) ===
            referenceKey(expectedRegistryRef),
            "Supervisor Registry changed; review again"
        );

        reservationEntries.push({
            reference: registry.utxo.input,
            purpose: "registry-state"
        });

        previousDatum = registry.datum;

        result = await buildUpdateSupervisorTx(
            adapter.createBuilder(),
            {
                institution: gad,
                funding,
                registryUtxo: registry.utxo,
                newSupervisor,
                ...(lockedLovelace === undefined
                    ? {}
                    : { lockedLovelace })
            }
        );

        expectedDatum = {
            supervisor: result.newSupervisor,
            version: result.newVersion
        };
    }

    const keys = reservationEntries.map(
        entry => referenceKey(entry.reference)
    );

    requireThat(
        new Set(keys).size === keys.length,
        "Duplicate transaction input"
    );

    const expectedSigners = [
        gad.administrator,
        gad.institution.treasury
    ].sort();

    requireThat(
        JSON.stringify(
            [...result.requiredSigners].sort()
        ) === JSON.stringify(expectedSigners),
        "Unexpected Registry transaction signers"
    );

    requireThat(
        result.registryAddress === gad.registry.address &&
        result.registryAssetUnit ===
            gad.registry.registryAssetUnit,
        "Unexpected Registry identity"
    );

    return {
        operationType,
        unsignedTx: result.unsignedTx,
        requiredSigners: result.requiredSigners,

        expectedState: {
            address: result.registryAddress,
            assetUnit: result.registryAssetUnit,
            datum: expectedDatum
        },

        previousState: previousDatum,
        reservationEntries,

        signerRoles: {
            administrator: gad.administrator,
            treasury: gad.institution.treasury
        }
    };
}
