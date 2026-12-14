import {
    toAssetUnit,
    fromAssetUnit,
    deserializeSupervisorRegistryDatum,
    deserializeEvidenceDatum
} from "@evitrace/blockchain-sdk";

async function fetchUniqueState(
    provider,
    address,
    assetUnit
) {
    const utxos = await provider.fetchAddressUTxOs(
        address,
        assetUnit
    );

    if (!Array.isArray(utxos)) {
        throw new Error("Invalid provider response");
    }

    const matches = utxos.filter(utxo =>
        Array.isArray(utxo.output?.amount) &&
        utxo.output.amount.some(
            asset => asset.unit === assetUnit
        )
    );

    if (matches.length !== 1) {
        throw new Error("Expected a unique state UTxO");
    }

    const utxo = matches[0];

    if (utxo.output.address !== address) {
        throw new Error("Unexpected state address");
    }

    const assets = utxo.output.amount.filter(
        asset => asset.unit === assetUnit
    );

    if (
        assets.length !== 1 ||
        assets[0].quantity !== "1"
    ) {
        throw new Error("Invalid state NFT quantity");
    }

    if (
        typeof utxo.output.plutusData !== "string" ||
        !utxo.output.plutusData.trim()
    ) {
        throw new Error("Missing inline datum");
    }

    return utxo;
}

export async function fetchRegistryState(
    provider,
    deployment,
    institutionId = "gad"
) {
    const institution = deployment.institutions.find(
        item => item.id === institutionId
    );

    if (!institution) {
        throw new Error("Institution not configured");
    }

    const registry = institution.registry;

    const utxo = await fetchUniqueState(
        provider,
        registry.address,
        registry.registryAssetUnit
    );

    const datum =
        deserializeSupervisorRegistryDatum(
            utxo.output.plutusData
        );

    return { institution, utxo, datum };
}

export async function fetchEvidenceState(
    provider,
    deployment,
    assetId
) {
    const assetUnit = toAssetUnit(assetId);

    const normalizedId = fromAssetUnit(assetUnit);

    if (
        normalizedId.policyId !==
        deployment.evidence.policyId
    ) {
        throw new Error("Unexpected Evidence policy ID");
    }

    const utxo = await fetchUniqueState(
        provider,
        deployment.evidence.address,
        assetUnit
    );

    const datum = deserializeEvidenceDatum(
        utxo.output.plutusData
    );

    if (datum.assetName !== normalizedId.assetName) {
        throw new Error("Evidence datum identity mismatch");
    }

    return { assetId: normalizedId, utxo, datum };
}
