import test from "node:test";
import assert from "node:assert/strict";

import {
    createBlockfrostObserver
} from "./blockchain/blockfrost-observer.mjs";

const txId = "11".repeat(32);
const blockHash = "22".repeat(32);

function fixture() {
    const calls = [];

    const tx = {
        hash: txId,
        block: blockHash,
        block_height: 100,
        valid_contract: true
    };

    const utxos = {
        hash: txId,

        outputs: [{
            output_index: 0,
            address: "addr_test1fixture",

            amount: [
                {
                    unit: "lovelace",
                    quantity: "4000000"
                },
                {
                    unit: "33".repeat(60),
                    quantity: "1"
                }
            ],

            inline_datum: "d87980",
            collateral: false
        }]
    };

    const block = {
        hash: blockHash,
        height: 100,
        confirmations: 8
    };

    let txReads = 0;

    const options = {
        projectId: "preprodTestOnly",

        async fetchImpl(url, request) {
            calls.push({ url, request });

            if (url.endsWith(`/txs/${txId}`)) {
                txReads++;

                return Response.json(tx);
            }

            if (
                url.endsWith(
                    `/txs/${txId}/utxos`
                )
            ) {
                return Response.json(utxos);
            }

            if (url.endsWith("/blocks/100")) {
                return Response.json(block);
            }

            throw new Error(
                "Unexpected test endpoint"
            );
        }
    };

    return {
        tx,
        utxos,
        block,
        calls,
        options,

        observer() {
            return createBlockfrostObserver(options);
        }
    };
}

test("observe transaction and convert output format", async () => {
    const f = fixture();

    const result =
        await f.observer().observeTransaction(txId);

    assert.equal(result.transactionId, txId);
    assert.equal(result.confirmations, 8);
    assert.equal(result.validContract, true);
    assert.equal(result.blockHash, blockHash);

    assert.equal(
        result.outputs[0].input.txHash,
        txId
    );

    assert.equal(
        result.outputs[0].output.plutusData,
        "d87980"
    );

    assert.equal(f.calls.length, 4);

    assert.ok(
        f.calls.every(call =>
            call.url.startsWith(
                "https://cardano-preprod.blockfrost.io/api/v0/"
            ) &&
            call.request.method === "GET"
        )
    );
});

test("unobserved transaction returns null", async () => {
    const f = fixture();

    f.options.fetchImpl = async () =>
        Response.json({}, { status: 404 });

    assert.equal(
        await f.observer().observeTransaction(txId),
        null
    );
});

test("authentication rate limit and server errors remain errors", async () => {
    for (const status of [403, 429, 500]) {
        const f = fixture();

        f.options.fetchImpl = async () =>
            Response.json({}, { status });

        await assert.rejects(
            f.observer().observeTransaction(txId),
            new RegExp(`Blockfrost HTTP ${status}`)
        );
    }
});

test("network outage is not transaction rejection", async () => {
    const f = fixture();

    f.options.fetchImpl = async () => {
        throw new Error("Offline");
    };

    await assert.rejects(
        f.observer().observeTransaction(txId),
        /Blockfrost network request failed/
    );
});

test("reject missing contract execution result", async () => {
    const f = fixture();

    delete f.tx.valid_contract;

    await assert.rejects(
        f.observer().observeTransaction(txId),
        /Missing contract execution result/
    );
});

test("preserve unsuccessful contract execution", async () => {
    const f = fixture();

    f.tx.valid_contract = false;

    const result =
        await f.observer().observeTransaction(txId);

    assert.equal(result.validContract, false);
});

test("reject changed containing block", async () => {
    const f = fixture();

    f.block.hash = "99".repeat(32);

    await assert.rejects(
        f.observer().observeTransaction(txId),
        /Containing block changed/
    );
});

test("reject transaction moved during observation", async () => {
    const f = fixture();

    const original = f.options.fetchImpl;
    let reads = 0;

    f.options.fetchImpl = async (url, request) => {
        if (
            url.endsWith(`/txs/${txId}`) &&
            ++reads === 2
        ) {
            return Response.json({
                ...f.tx,
                block: "99".repeat(32)
            });
        }

        return original(url, request);
    };

    await assert.rejects(
        f.observer().observeTransaction(txId),
        /Transaction observation changed/
    );
});

test("exclude collateral return outputs", async () => {
    const f = fixture();

    f.utxos.outputs.push({
        ...f.utxos.outputs[0],
        output_index: 1,
        collateral: true
    });

    const result =
        await f.observer().observeTransaction(txId);

    assert.equal(result.outputs.length, 1);
});

test("preserve absence of inline datum", async () => {
    const f = fixture();

    f.utxos.outputs[0].inline_datum = null;

    const result =
        await f.observer().observeTransaction(txId);

    assert.equal(
        result.outputs[0].output.plutusData,
        undefined
    );
});

test("missing output endpoint is not an unobserved transaction", async () => {
    const f = fixture();
    const original = f.options.fetchImpl;

    f.options.fetchImpl = async (url, request) => {
        if (url.endsWith("/utxos")) {
            return Response.json(
                {},
                { status: 404 }
            );
        }

        return original(url, request);
    };

    await assert.rejects(
        f.observer().observeTransaction(txId),
        /Blockfrost HTTP 404/
    );
});

test("reject incorrect network configuration and transaction ID", async () => {
    assert.throws(
        () => createBlockfrostObserver({
            projectId: "mainnetTestOnly"
        }),
        /Preprod Blockfrost project ID required/
    );

    const f = fixture();

    await assert.rejects(
        f.observer().observeTransaction("invalid"),
        /Invalid transaction ID/
    );

    assert.equal(f.calls.length, 0);
});
