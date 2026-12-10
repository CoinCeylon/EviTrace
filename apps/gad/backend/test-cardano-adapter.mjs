import test from "node:test";
import assert from "node:assert/strict";

import {
    createCardanoAdapter
} from "./blockchain/cardano.mjs";

function createFakeSdk() {
    const calls = {
        providers: [],
        builders: []
    };

    const sdk = {
        createCardanoProvider(projectId) {
            calls.providers.push(projectId);
            return { type: "test-provider" };
        },

        createTransactionBuilder(projectId, options) {
            const builder = {
                id: calls.builders.length + 1,
                projectId,
                options
            };

            calls.builders.push(builder);
            return builder;
        }
    };

    return { sdk, calls };
}

test("reject missing Blockfrost configuration", () => {
    const { sdk, calls } = createFakeSdk();

    assert.throws(
        () => createCardanoAdapter(
            { projectId: "" },
            sdk
        ),
        /Missing Blockfrost project ID/
    );

    assert.equal(calls.providers.length, 0);
});

test("reject unsupported evaluator", () => {
    const { sdk, calls } = createFakeSdk();

    assert.throws(
        () => createCardanoAdapter(
            {
                projectId: "test-project",
                evaluator: "invalid"
            },
            sdk
        ),
        /Unsupported transaction evaluator/
    );

    assert.equal(calls.providers.length, 0);
});

test("initialize provider with Blockfrost evaluator", () => {
    const { sdk, calls } = createFakeSdk();

    const adapter = createCardanoAdapter(
        { projectId: "test-project" },
        sdk
    );

    assert.equal(adapter.evaluator, "blockfrost");
    assert.equal(adapter.provider.type, "test-provider");
    assert.equal(calls.providers.length, 1);
    assert.equal(calls.builders.length, 0);
});

test("create fresh transaction builder for every operation", () => {
    const { sdk, calls } = createFakeSdk();

    const adapter = createCardanoAdapter(
        { projectId: "test-project" },
        sdk
    );

    const first = adapter.createBuilder();
    const second = adapter.createBuilder();

    assert.notEqual(first, second);
    assert.equal(calls.builders.length, 2);
    assert.equal(calls.providers.length, 1);
    assert.equal(first.options.evaluator, "blockfrost");
});

test("support explicit Scalus evaluator", () => {
    const { sdk } = createFakeSdk();

    const adapter = createCardanoAdapter(
        {
            projectId: "test-project",
            evaluator: "scalus"
        },
        sdk
    );

    const builder = adapter.createBuilder();

    assert.equal(builder.options.evaluator, "scalus");
});
