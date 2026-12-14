import test from "node:test";
import assert from "node:assert/strict";

import {
    createTransactionBuilder
} from "@evitrace/blockchain-sdk";

import {
    buildBoundedOperation
} from "./blockchain/validity.mjs";

function syntheticTransaction({
    start = true,
    expiry = true,
    expiryHex = "1896"
} = {}) {
    const fields = [
        "0080",
        "0180",
        "0200"
    ];

    if (expiry) {
        fields.push("03" + expiryHex);
    }

    if (start) {
        fields.push("08185a");
    }

    const body =
        (160 + fields.length).toString(16) +
        fields.join("");

    return "84" + body + "a0f5f6";
}

function fixture() {
    const calls = [];

    const provider = {};

    const builder = {
        invalidBefore(slot) {
            calls.push(["start", slot]);
        },

        invalidHereafter(slot) {
            calls.push(["expiry", slot]);
        }
    };

    const adapter = {
        provider,

        createBuilder() {
            calls.push(["create"]);
            return builder;
        }
    };

    const options = {
        adapter,
        validFromSlot: 90,
        validUntilSlot: 150,

        async build(scopedAdapter) {
            assert.equal(
                scopedAdapter.provider,
                provider
            );

            scopedAdapter.createBuilder();

            calls.push(["complete"]);

            return {
                unsignedTx: syntheticTransaction(),
                operationType: "ACCEPT_EVIDENCE"
            };
        }
    };

    return { calls, builder, options };
}

test("configure validity before transaction completion", async () => {
    const f = fixture();

    const result =
        await buildBoundedOperation(f.options);

    assert.deepEqual(f.calls, [
        ["create"],
        ["start", 90],
        ["expiry", 150],
        ["complete"]
    ]);

    assert.deepEqual(result.validity, {
        validFromSlot: 90,
        validUntilSlot: 150
    });

    assert.equal(
        result.unsignedTx,
        syntheticTransaction()
    );
});

test("reject reversed transaction validity interval", async () => {
    const f = fixture();

    f.options.validUntilSlot = 80;

    await assert.rejects(
        buildBoundedOperation(f.options),
        /Invalid transaction validity interval/
    );

    assert.equal(f.calls.length, 0);
});

test("reject invalid slot numbers", async () => {
    for (const invalid of [-1, 1.5, NaN, "90"]) {
        const f = fixture();

        f.options.validFromSlot = invalid;

        await assert.rejects(
            buildBoundedOperation(f.options),
            /Invalid transaction validity interval/
        );
    }
});

test("reject unsupported builder validity configuration", async () => {
    const f = fixture();

    delete f.builder.invalidHereafter;

    await assert.rejects(
        buildBoundedOperation(f.options),
        /Builder validity configuration unavailable/
    );
});

test("reject completed transaction without expiration", async () => {
    const f = fixture();

    f.options.build = async adapter => {
        adapter.createBuilder();

        return {
            unsignedTx: syntheticTransaction({
                expiry: false
            })
        };
    };

    await assert.rejects(
        buildBoundedOperation(f.options),
        /no validity interval/
    );
});

test("reject unexpected completed transaction expiration", async () => {
    const f = fixture();

    f.options.build = async adapter => {
        adapter.createBuilder();

        return {
            unsignedTx: syntheticTransaction({
                expiryHex: "1897"
            })
        };
    };

    await assert.rejects(
        buildBoundedOperation(f.options),
        /validity mismatch/
    );
});

test("reject operation bypassing configured builder", async () => {
    const f = fixture();

    f.options.build = async () => ({
        unsignedTx: syntheticTransaction()
    });

    await assert.rejects(
        buildBoundedOperation(f.options),
        /did not use configured builder/
    );
});

test("reject reuse of operation builder", async () => {
    const f = fixture();

    f.options.build = async adapter => {
        adapter.createBuilder();
        adapter.createBuilder();
    };

    await assert.rejects(
        buildBoundedOperation(f.options),
        /Operation builder already created/
    );
});

test("installed SDK builder accepts validity configuration", () => {
    const builder =
        createTransactionBuilder("preprodTestOnly");

    builder.invalidBefore(90);
    builder.invalidHereafter(150);

    const range =
        builder.meshTxBuilderBody?.validityRange;

    assert.ok(
        range,
        "Builder validity range unavailable"
    );

    assert.equal(Number(range.invalidBefore), 90);
    assert.equal(Number(range.invalidHereafter), 150);

    console.log("Actual SDK validity range:", range);
});
