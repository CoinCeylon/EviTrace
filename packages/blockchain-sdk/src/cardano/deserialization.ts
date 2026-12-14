// EviTrace Cardano Plutus Data deserialization

import {
    deserializeDatum,
} from "@meshsdk/core";

import {
    type EvidenceDatum,
    type SupervisorRegistryDatum,
} from "./types.js";

import {
    assertHexLength,
    assertEvidenceDatum,
    assertSupervisorRegistryDatum,
} from "./validation.js";

// Common deserialization helpers

function asRecord(
    value: unknown,
    fieldName: string
): Record<string, unknown> {
    if (
        typeof value !== "object" ||
        value === null ||
        Array.isArray(value)
    ) {
        throw new Error(
            `${fieldName} must be a Plutus Data object`
        );
    }

    return value as Record<string, unknown>;
}

// Decode CBOR into the Mesh decoded data representation.

function decodePlutusData(
    cbor: string
): unknown {
    if (
        typeof cbor !== "string" ||
        cbor.length === 0 ||
        cbor.length % 2 !== 0 ||
        !/^[0-9a-fA-F]+$/.test(cbor)
    ) {
        throw new Error("Invalid CBOR hexadecimal string");
    }

    return deserializeDatum<unknown>(cbor);
}

// Read and validate a constructor.

function readConstructor(
    value: unknown,
    expectedIndex: bigint,
    expectedFieldCount: number,
    fieldName: string
): unknown[] {
    const data = asRecord(value, fieldName);

    if (
        !Object.hasOwn(data, "constructor") ||
        data["constructor"] !== expectedIndex
    ) {
        throw new Error(
            `${fieldName} has an invalid constructor index`
        );
    }

    if (
        !Array.isArray(data.fields) ||
        data.fields.length !== expectedFieldCount
    ) {
        throw new Error(
            `${fieldName} has an invalid field count`
        );
    }

    return data.fields;
}

// Read and validate a hexadecimal byte array.

function readBytes(
    value: unknown,
    expectedBytes: number,
    fieldName: string
): string {
    const data = asRecord(value, fieldName);

    if (typeof data.bytes !== "string") {
        throw new Error(
            `${fieldName} must be a byte array`
        );
    }

    assertHexLength(
        data.bytes,
        expectedBytes,
        fieldName
    );

    return data.bytes.toLowerCase();
}

// Read an integer without losing precision.

function readInteger(
    value: unknown,
    fieldName: string
): bigint {
    const data = asRecord(value, fieldName);

    if (typeof data.int !== "bigint") {
        throw new Error(
            `${fieldName} must be a bigint`
        );
    }

    return data.int;
}

// Decode Aiken Option<ByteArray>.
//
// Some = Constructor 0(value)
// None = Constructor 1()

function readOptionalBytes(
    value: unknown,
    expectedBytes: number,
    fieldName: string
): string | null {
    const data = asRecord(value, fieldName);

    if (data["constructor"] === 1n) {
        readConstructor(
            value,
            1n,
            0,
            fieldName
        );

        return null;
    }

    if (data["constructor"] === 0n) {
        const fields = readConstructor(
            value,
            0n,
            1,
            fieldName
        );

        return readBytes(
            fields[0],
            expectedBytes,
            fieldName
        );
    }

    throw new Error(
        `${fieldName} has an invalid Option constructor`
    );
}


// Supervisor Registry Datum deserialization

export function deserializeSupervisorRegistryDatum(
    cbor: string
): SupervisorRegistryDatum {
    const decoded = decodePlutusData(cbor);

    const fields = readConstructor(
        decoded,
        0n,
        2,
        "SupervisorRegistryDatum"
    );

    const datum: SupervisorRegistryDatum = {
        supervisor: readBytes(
            fields[0],
            28,
            "Supervisor"
        ),

        version: readInteger(
            fields[1],
            "Version"
        ),
    };

    assertSupervisorRegistryDatum(datum);

    return datum;
}

// Evidence Datum deserialization

export function deserializeEvidenceDatum(
    cbor: string
): EvidenceDatum {
    const decoded = decodePlutusData(cbor);

    const fields = readConstructor(
        decoded,
        0n,
        9,
        "EvidenceDatum"
    );

    const datum: EvidenceDatum = {
        assetName: readBytes(
            fields[0],
            32,
            "Asset name"
        ),

        caseLinkCommitment: readBytes(
            fields[1],
            32,
            "Case link commitment"
        ),

        evidenceCommitment: readBytes(
            fields[2],
            32,
            "Evidence commitment"
        ),

        custodian: readBytes(
            fields[3],
            28,
            "Custodian"
        ),

        assignedExaminer: readOptionalBytes(
            fields[4],
            28,
            "Assigned examiner"
        ),

        pendingRecipient: readOptionalBytes(
            fields[5],
            28,
            "Pending recipient"
        ),

        reportCommitment: readOptionalBytes(
            fields[6],
            32,
            "Report commitment"
        ),

        eventCommitment: readBytes(
            fields[7],
            32,
            "Event commitment"
        ),

        version: readInteger(
            fields[8],
            "Version"
        ),
    };

    assertEvidenceDatum(datum);

    return datum;
}
