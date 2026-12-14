import test from "node:test";
import assert from "node:assert/strict";

import {
    mConStr0,
    mConStr1,
    mConStr2,
    deserializeDatum,
} from "@meshsdk/core";

import {
    InstitutionKind,
    encodePlutusData,
    serializeOption,
    serializeOutputReference,
    serializeInstitutionKind,
    serializeInstitution,
    serializeSupervisorRegistryParameters,
    serializeSupervisorRegistryDatum,
    serializeRegistryMintAction,
    serializeRegistrySpendAction,
    serializeEvidenceValidatorParameters,
    serializeEvidenceDatum,
    serializeEvidenceMintAction,
    serializeEvidenceSpendAction,
    deserializeSupervisorRegistryDatum,
    deserializeEvidenceDatum,
} from "../dist/index.js";

// Test fixtures

const administrator = "11".repeat(28);
const treasury = "22".repeat(28);
const supervisor = "33".repeat(28);
const officer = "44".repeat(28);
const examiner = "55".repeat(28);
const recipient = "66".repeat(28);

const eventCommitment = "aa".repeat(32);
const reportCommitment = "bb".repeat(32);

const seed = {
    transactionId: "ab".repeat(32),
    outputIndex: 0,
};

const policeA = {
    kind: InstitutionKind.Police,
    treasury,
    registryPolicyId: "cc".repeat(28),
    registryAssetName: "dd".repeat(32),
};

const gad = {
    kind: InstitutionKind.GovernmentAnalyst,
    treasury: recipient,
    registryPolicyId: "ee".repeat(28),
    registryAssetName: "ff".repeat(32),
};

const registryDatum = {
    supervisor,
    version: 0n,
};

const evidenceDatum = {
    assetName: "11".repeat(32),
    caseLinkCommitment: "22".repeat(32),
    evidenceCommitment: "33".repeat(32),
    custodian: treasury,
    assignedExaminer: null,
    pendingRecipient: null,
    reportCommitment: null,
    eventCommitment,
    version: 0n,
};

// Decode native Mesh Data into the detailed Plutus Data format.

function decode(data) {
    return deserializeDatum(
        encodePlutusData(data)
    );
}

// Common serialization tests

test("Encode Some value using constructor 0", () => {
    assert.deepEqual(
        decode(serializeOption("abcd")),
        {
            constructor: 0n,
            fields: [{ bytes: "abcd" }],
        }
    );
});

test("Encode None using constructor 1", () => {
    assert.deepEqual(
        decode(serializeOption(null)),
        {
            constructor: 1n,
            fields: [],
        }
    );
});

test("Serialize OutputReference in exact field order", () => {
    assert.deepEqual(
        decode(serializeOutputReference(seed)),
        {
            constructor: 0n,
            fields: [
                { bytes: seed.transactionId },
                { int: 0n },
            ],
        }
    );
});

test("Reject invalid OutputReference", () => {
    assert.throws(() =>
        serializeOutputReference({
            ...seed,
            outputIndex: -1,
        })
    );
});

test("Encode Police institution kind", () => {
    assert.deepEqual(
        decode(
            serializeInstitutionKind(
                InstitutionKind.Police
            )
        ),
        {
            constructor: 0n,
            fields: [],
        }
    );
});

test("Encode Government Analyst institution kind", () => {
    assert.deepEqual(
        decode(
            serializeInstitutionKind(
                InstitutionKind.GovernmentAnalyst
            )
        ),
        {
            constructor: 1n,
            fields: [],
        }
    );
});

test("Serialize Institution in exact field order", () => {
    assert.deepEqual(
        decode(serializeInstitution(policeA)),
        {
            constructor: 0n,
            fields: [
                {
                    constructor: 0n,
                    fields: [],
                },
                { bytes: policeA.treasury },
                { bytes: policeA.registryPolicyId },
                { bytes: policeA.registryAssetName },
            ],
        }
    );
});

// Supervisor Registry serialization tests

test("Serialize registry parameters in exact order", () => {
    const parameters =
        serializeSupervisorRegistryParameters({
            administrator,
            treasury,
            seed,
        });

    assert.equal(parameters.length, 3);

    assert.deepEqual(
        parameters.map(decode),
        [
            { bytes: administrator },
            { bytes: treasury },
            {
                constructor: 0n,
                fields: [
                    { bytes: seed.transactionId },
                    { int: 0n },
                ],
            },
        ]
    );
});

test("Round-trip Supervisor Registry Datum", () => {
    const cbor = encodePlutusData(
        serializeSupervisorRegistryDatum(
            registryDatum
        )
    );

    assert.deepEqual(
        deserializeSupervisorRegistryDatum(cbor),
        registryDatum
    );
});

test("Preserve large bigint registry version", () => {
    const datum = {
        ...registryDatum,
        version: 9007199254740993n,
    };

    const cbor = encodePlutusData(
        serializeSupervisorRegistryDatum(datum)
    );

    assert.deepEqual(
        deserializeSupervisorRegistryDatum(cbor),
        datum
    );
});

test("Serialize registry initialization redeemer", () => {
    assert.deepEqual(
        decode(
            serializeRegistryMintAction({
                type: "InitializeRegistry",
            })
        ),
        {
            constructor: 0n,
            fields: [],
        }
    );
});

test("Serialize supervisor update redeemer", () => {
    assert.deepEqual(
        decode(
            serializeRegistrySpendAction({
                type: "UpdateSupervisor",
                newSupervisor: officer,
            })
        ),
        {
            constructor: 0n,
            fields: [
                { bytes: officer },
            ],
        }
    );
});

// Evidence Validator parameter tests

test("Encode institutions as one validator parameter", () => {
    const parameters =
        serializeEvidenceValidatorParameters({
            institutions: [policeA, gad],
        });

    assert.equal(parameters.length, 1);
    assert.equal(parameters[0].length, 2);

    assert.deepEqual(
        decode(parameters[0]),
        {
            list: [
                decode(serializeInstitution(policeA)),
                decode(serializeInstitution(gad)),
            ],
        }
    );
});

// Evidence Datum serialization tests

test("Serialize Evidence Datum in exact field order", () => {
    assert.deepEqual(
        decode(serializeEvidenceDatum(evidenceDatum)),
        {
            constructor: 0n,
            fields: [
                { bytes: evidenceDatum.assetName },
                { bytes: evidenceDatum.caseLinkCommitment },
                { bytes: evidenceDatum.evidenceCommitment },
                { bytes: treasury },
                {
                    constructor: 1n,
                    fields: [],
                },
                {
                    constructor: 1n,
                    fields: [],
                },
                {
                    constructor: 1n,
                    fields: [],
                },
                { bytes: eventCommitment },
                { int: 0n },
            ],
        }
    );
});

test("Round-trip initial Evidence Datum", () => {
    const cbor = encodePlutusData(
        serializeEvidenceDatum(evidenceDatum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        evidenceDatum
    );
});

test("Round-trip Evidence Datum with pending transfer", () => {
    const datum = {
        ...evidenceDatum,
        pendingRecipient: recipient,
        version: 1n,
    };

    const cbor = encodePlutusData(
        serializeEvidenceDatum(datum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        datum
    );
});

test("Round-trip Evidence Datum with assigned examiner", () => {
    const datum = {
        ...evidenceDatum,
        custodian: recipient,
        assignedExaminer: examiner,
        version: 3n,
    };

    const cbor = encodePlutusData(
        serializeEvidenceDatum(datum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        datum
    );
});

test("Round-trip Evidence Datum with report commitment", () => {
    const datum = {
        ...evidenceDatum,
        custodian: recipient,
        assignedExaminer: examiner,
        reportCommitment,
        version: 4n,
    };

    const cbor = encodePlutusData(
        serializeEvidenceDatum(datum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        datum
    );
});

test("Preserve large bigint evidence version", () => {
    const datum = {
        ...evidenceDatum,
        version: 9007199254740993n,
    };

    const cbor = encodePlutusData(
        serializeEvidenceDatum(datum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        datum
    );
});

test("Normalize uppercase hexadecimal values", () => {
    const datum = {
        ...evidenceDatum,
        eventCommitment:
            eventCommitment.toUpperCase(),
    };

    const cbor = encodePlutusData(
        serializeEvidenceDatum(datum)
    );

    assert.deepEqual(
        deserializeEvidenceDatum(cbor),
        evidenceDatum
    );
});

// Evidence redeemer tests

test("Serialize RegisterEvidence redeemer", () => {
    assert.deepEqual(
        decode(
            serializeEvidenceMintAction({
                type: "RegisterEvidence",
                seed,
                officer,
            })
        ),
        {
            constructor: 0n,
            fields: [
                {
                    constructor: 0n,
                    fields: [
                        { bytes: seed.transactionId },
                        { int: 0n },
                    ],
                },
                { bytes: officer },
            ],
        }
    );
});

test("Serialize InitiateTransfer redeemer", () => {
    assert.deepEqual(
        decode(
            serializeEvidenceSpendAction({
                type: "InitiateTransfer",
                officer,
                recipient,
                eventCommitment,
            })
        ),
        {
            constructor: 0n,
            fields: [
                { bytes: officer },
                { bytes: recipient },
                { bytes: eventCommitment },
            ],
        }
    );
});

test("Serialize AcceptTransfer redeemer", () => {
    assert.deepEqual(
        decode(
            serializeEvidenceSpendAction({
                type: "AcceptTransfer",
                officer,
                eventCommitment,
            })
        ),
        {
            constructor: 1n,
            fields: [
                { bytes: officer },
                { bytes: eventCommitment },
            ],
        }
    );
});

test("Serialize AssignExaminer redeemer", () => {
    assert.deepEqual(
        decode(
            serializeEvidenceSpendAction({
                type: "AssignExaminer",
                officer,
                examiner,
                eventCommitment,
            })
        ),
        {
            constructor: 2n,
            fields: [
                { bytes: officer },
                { bytes: examiner },
                { bytes: eventCommitment },
            ],
        }
    );
});

test("Serialize RecordReport redeemer", () => {
    assert.deepEqual(
        decode(
            serializeEvidenceSpendAction({
                type: "RecordReport",
                examiner,
                reportCommitment,
                eventCommitment,
            })
        ),
        {
            constructor: 3n,
            fields: [
                { bytes: examiner },
                { bytes: reportCommitment },
                { bytes: eventCommitment },
            ],
        }
    );
});

test("Reject redeemer with invalid event commitment", () => {
    assert.throws(() =>
        serializeEvidenceSpendAction({
            type: "AcceptTransfer",
            officer,
            eventCommitment: "abcd",
        })
    );
});

// Malformed datum rejection tests

test("Reject invalid CBOR hexadecimal string", () => {
    assert.throws(() =>
        deserializeEvidenceDatum("invalid")
    );
});

test("Reject incorrect registry constructor", () => {
    const cbor = encodePlutusData(
        mConStr1([supervisor, 0n])
    );

    assert.throws(() =>
        deserializeSupervisorRegistryDatum(cbor)
    );
});

test("Reject incorrect registry field count", () => {
    const cbor = encodePlutusData(
        mConStr0([supervisor])
    );

    assert.throws(() =>
        deserializeSupervisorRegistryDatum(cbor)
    );
});

test("Reject invalid registry supervisor hash", () => {
    const cbor = encodePlutusData(
        mConStr0(["abcd", 0n])
    );

    assert.throws(() =>
        deserializeSupervisorRegistryDatum(cbor)
    );
});

test("Reject negative decoded registry version", () => {
    const cbor = encodePlutusData(
        mConStr0([supervisor, -1n])
    );

    assert.throws(() =>
        deserializeSupervisorRegistryDatum(cbor)
    );
});

test("Reject incorrect Evidence Datum constructor", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const cbor = encodePlutusData(
        mConStr1(data.fields)
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});

test("Reject incorrect Evidence Datum field count", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const cbor = encodePlutusData(
        mConStr0(data.fields.slice(0, 8))
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});

test("Reject invalid optional constructor", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const fields = [...data.fields];

    fields[4] = mConStr2([]);

    const cbor = encodePlutusData(
        mConStr0(fields)
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});

test("Reject malformed None containing fields", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const fields = [...data.fields];

    fields[4] = mConStr1([examiner]);

    const cbor = encodePlutusData(
        mConStr0(fields)
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});

test("Reject malformed Some without fields", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const fields = [...data.fields];

    fields[4] = mConStr0([]);

    const cbor = encodePlutusData(
        mConStr0(fields)
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});

test("Reject decoded self-directed pending transfer", () => {
    const data = serializeEvidenceDatum(evidenceDatum);

    const fields = [...data.fields];

    fields[5] = mConStr0([treasury]);

    const cbor = encodePlutusData(
        mConStr0(fields)
    );

    assert.throws(() =>
        deserializeEvidenceDatum(cbor)
    );
});
