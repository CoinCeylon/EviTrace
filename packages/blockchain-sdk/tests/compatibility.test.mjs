import test from "node:test";
import assert from "node:assert/strict";

import {
    serializeOutputReference,
    encodePlutusData,
} from "../dist/index.js";

// Independent cross-language CBOR compatibility vectors
//
// Reference values generated using Python and verified
// against Aiken cbor.serialise().

const transactionId = "ab".repeat(32);

const vectors = [
    {
        outputIndex: 0,
        encodedIndex: "00",
    },
    {
        outputIndex: 1,
        encodedIndex: "01",
    },
    {
        outputIndex: 23,
        encodedIndex: "17",
    },
    {
        outputIndex: 24,
        encodedIndex: "1818",
    },
    {
        outputIndex: 255,
        encodedIndex: "18ff",
    },
    {
        outputIndex: 256,
        encodedIndex: "190100",
    },
    {
        outputIndex: 65535,
        encodedIndex: "19ffff",
    },
];

// CBOR compatibility tests

for (const vector of vectors) {
    test(
        `Match Aiken CBOR for output index ${vector.outputIndex}`,
        () => {
            const reference = {
                transactionId,
                outputIndex: vector.outputIndex,
            };

            const expectedCbor =
                "d8799f5820" +
                transactionId +
                vector.encodedIndex +
                "ff";

            const actualCbor = encodePlutusData(
                serializeOutputReference(reference)
            );

            assert.equal(
                actualCbor,
                expectedCbor
            );
        }
    );
}
