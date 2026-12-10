import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
    mkdtempSync,
    rmSync
} from "node:fs";

import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    createSqliteReservations
} from "./blockchain/reservations.mjs";

function entry(byte, purpose = "funding") {
    return {
        reference: {
            txHash: byte.repeat(32),
            outputIndex: 0
        },
        purpose
    };
}

function fixture(t) {
    const db = new DatabaseSync(":memory:");

    t.after(() => db.close());

    return createSqliteReservations(db);
}

test("reserve funding and collateral together", async t => {
    const store = fixture(t);

    await store.reserve("OP-001", [
        entry("11"),
        entry("12", "collateral")
    ]);

    const rows = await store.list();

    assert.equal(rows.length, 2);
    assert.equal(rows[0].operationId, "OP-001");
    assert.equal(rows[1].purpose, "collateral");
});

test("reject an input reserved by another operation", async t => {
    const store = fixture(t);

    await store.reserve("OP-001", [entry("11")]);

    await assert.rejects(
        store.reserve("OP-002", [entry("11")])
    );

    assert.equal((await store.list()).length, 1);
});

test("reserve multiple inputs atomically", async t => {
    const store = fixture(t);

    await store.reserve("OP-001", [entry("11")]);

    await assert.rejects(
        store.reserve("OP-002", [
            entry("22"),
            entry("11")
        ])
    );

    const rows = await store.list();

    assert.equal(rows.length, 1);
    assert.equal(rows[0].operationId, "OP-001");
});

test("reject duplicate inputs within one request", async t => {
    const store = fixture(t);

    await assert.rejects(
        store.reserve("OP-001", [
            entry("11"),
            entry("11", "collateral")
        ]),
        /Duplicate reservation input/
    );

    assert.equal((await store.list()).length, 0);
});

test("reject invalid reservation purpose", async t => {
    const store = fixture(t);

    await assert.rejects(
        store.reserve("OP-001", [
            entry("11", "invalid")
        ]),
        /Invalid reservation purpose/
    );
});

test("reject invalid operation identifier", async t => {
    const store = fixture(t);

    await assert.rejects(
        store.reserve("", [entry("11")]),
        /Invalid operation ID/
    );
});

test("return reserved references for Treasury selection", async t => {
    const store = fixture(t);

    await store.reserve("OP-001", [entry("11")]);

    const refs = await store.excludedRefs();

    assert.equal(refs.length, 1);
    assert.equal(refs[0].txHash, "11".repeat(32));
    assert.equal(refs[0].outputIndex, 0);
});

test("reservations survive database restart", async () => {
    const dir = mkdtempSync(
        join(tmpdir(), "gad-reservations-")
    );

    const file = join(dir, "test.sqlite");

    try {
        const first = new DatabaseSync(file);

        try {
            const store = createSqliteReservations(first);
            await store.reserve("OP-001", [entry("11")]);
        } finally {
            first.close();
        }

        const second = new DatabaseSync(file);

        try {
            const store = createSqliteReservations(second);
            const rows = await store.list();

            assert.equal(rows.length, 1);
            assert.equal(rows[0].operationId, "OP-001");

            await assert.rejects(
                store.reserve("OP-002", [entry("11")])
            );
        } finally {
            second.close();
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("separate database connections cannot double reserve", async () => {
    const dir = mkdtempSync(
        join(tmpdir(), "gad-concurrent-")
    );

    const file = join(dir, "test.sqlite");

    const db1 = new DatabaseSync(file);
    const db2 = new DatabaseSync(file);

    try {
        const first = createSqliteReservations(db1);
        const second = createSqliteReservations(db2);

        const results = await Promise.allSettled([
            first.reserve("OP-001", [entry("11")]),
            second.reserve("OP-002", [entry("11")])
        ]);

        assert.equal(
            results.filter(
                x => x.status === "fulfilled"
            ).length,
            1
        );

        assert.equal(
            results.filter(
                x => x.status === "rejected"
            ).length,
            1
        );

        assert.equal((await first.list()).length, 1);
    } finally {
        db1.close();
        db2.close();

        rmSync(dir, { recursive: true, force: true });
    }
});
