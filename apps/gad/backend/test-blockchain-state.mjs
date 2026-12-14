import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
    serializeSupervisorRegistryDatum,
    serializeEvidenceDatum,
    encodePlutusData,
    toAssetUnit
} from "@evitrace/blockchain-sdk";

import {
    fetchRegistryState,
    fetchEvidenceState
} from "./blockchain/state.mjs";

const deployment = createCardanoDeploymentConfig({
    network: "preprod",
    institutions: [
        ["police-a", InstitutionKind.Police],
        ["police-b", InstitutionKind.Police],
        ["gad", InstitutionKind.GovernmentAnalyst]
    ].map(([id, kind], i) => ({
        id,
        kind,
        administrator:
            (i + 1).toString(16).padStart(2, "0").repeat(28),
        treasury:
            (i + 11).toString(16).padStart(2, "0").repeat(28),
        seed: {
            transactionId:
                (i + 21).toString(16).padStart(2, "0").repeat(32),
            outputIndex: 0
        }
    }))
});

const gad = deployment.institutions.find(
    item => item.id === "gad"
);

const assetId = {
    policyId: deployment.evidence.policyId,
    assetName: "31".repeat(32)
};

const registryDatum = {
    supervisor: "41".repeat(28),
    version: 1n
};

const evidenceDatum = {
    assetName: assetId.assetName,
    caseLinkCommitment: "51".repeat(32),
    evidenceCommitment: "52".repeat(32),
    custodian: deployment.institutions[1].institution.treasury,
    pendingRecipient: gad.institution.treasury,
    assignedExaminer: null,
    reportCommitment: null,
    eventCommitment: "53".repeat(32),
    version: 1n
};

function makeUtxo(address, unit, datum) {
    return {
        input: {
            txHash: "61".repeat(32),
            outputIndex: 0
        },
        output: {
            address,
            amount: [
                { unit: "lovelace", quantity: "3000000" },
                { unit, quantity: "1" }
            ],
            plutusData: datum
        }
    };
}

function registryUtxo() {
    return makeUtxo(
        gad.registry.address,
        gad.registry.registryAssetUnit,
        encodePlutusData(
            serializeSupervisorRegistryDatum(registryDatum)
        )
    );
}

function evidenceUtxo(datum = evidenceDatum) {
    return makeUtxo(
        deployment.evidence.address,
        toAssetUnit(assetId),
        encodePlutusData(
            serializeEvidenceDatum(datum)
        )
    );
}

function fakeProvider(utxos) {
    return {
        async fetchAddressUTxOs() {
            return utxos;
        }
    };
}

test("retrieve and decode current Registry state", async () => {
    const result = await fetchRegistryState(
        fakeProvider([registryUtxo()]),
        deployment
    );

    assert.deepEqual(result.datum, registryDatum);
});

test("retrieve and decode current Evidence state", async () => {
    const result = await fetchEvidenceState(
        fakeProvider([evidenceUtxo()]),
        deployment,
        assetId
    );

    assert.deepEqual(result.datum, evidenceDatum);
    assert.equal(typeof result.datum.version, "bigint");
});

test("reject unknown institution", async () => {
    await assert.rejects(
        fetchRegistryState(
            fakeProvider([]), deployment, "unknown"
        ),
        /Institution not configured/
    );
});

test("reject Evidence from another policy", async () => {
    await assert.rejects(
        fetchEvidenceState(
            fakeProvider([]),
            deployment,
            {
                ...assetId,
                policyId: "ff".repeat(28)
            }
        ),
        /Unexpected Evidence policy/
    );
});

test("reject missing state UTxO", async () => {
    await assert.rejects(
        fetchRegistryState(
            fakeProvider([]), deployment
        ),
        /unique state UTxO/
    );
});

test("reject multiple matching state UTxOs", async () => {
    await assert.rejects(
        fetchRegistryState(
            fakeProvider([
                registryUtxo(),
                registryUtxo()
            ]),
            deployment
        ),
        /unique state UTxO/
    );
});

test("reject incorrect contract address", async () => {
    const utxo = registryUtxo();
    utxo.output.address = "invalid-address";

    await assert.rejects(
        fetchRegistryState(
            fakeProvider([utxo]), deployment
        ),
        /Unexpected state address/
    );
});

test("reject incorrect NFT quantity", async () => {
    const utxo = registryUtxo();
    utxo.output.amount[1].quantity = "2";

    await assert.rejects(
        fetchRegistryState(
            fakeProvider([utxo]), deployment
        ),
        /Invalid state NFT quantity/
    );
});

test("reject missing inline datum", async () => {
    const utxo = registryUtxo();
    delete utxo.output.plutusData;

    await assert.rejects(
        fetchRegistryState(
            fakeProvider([utxo]), deployment
        ),
        /Missing inline datum/
    );
});

test("reject mismatched Evidence datum identity", async () => {
    const utxo = evidenceUtxo({
        ...evidenceDatum,
        assetName: "ff".repeat(32)
    });

    await assert.rejects(
        fetchEvidenceState(
            fakeProvider([utxo]),
            deployment,
            assetId
        ),
        /Evidence datum identity mismatch/
    );
});

test("reject malformed inline datum", async () => {
    const utxo = registryUtxo();
    utxo.output.plutusData = "invalid-cbor";

    await assert.rejects(
        fetchRegistryState(
            fakeProvider([utxo]), deployment
        )
    );
});
