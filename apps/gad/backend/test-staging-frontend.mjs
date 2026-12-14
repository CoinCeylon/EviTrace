import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import {
    mkdtempSync,
    mkdirSync,
    writeFileSync,
    rmSync
} from "node:fs";

import { tmpdir } from "node:os";
import path from "node:path";

import {
    attachStagingFrontend
} from "./blockchain/staging-frontend.mjs";

test("Staging frontend routing and API isolation", async t => {
    const dir = mkdtempSync(
        path.join(tmpdir(), "gad-frontend-")
    );

    mkdirSync(path.join(dir, "assets"));

    writeFileSync(
        path.join(dir, "index.html"),
        "<html>GAD staging</html>"
    );

    writeFileSync(
        path.join(dir, "assets", "index.js"),
        "console.log('GAD');"
    );

    writeFileSync(
        path.join(dir, "private.json"),
        '{"private":true}'
    );

    const server = http.createServer((req, res) => {
        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            api: true,
            route: req.url
        }));
    });

    await new Promise(resolve =>
        server.listen(0, "127.0.0.1", resolve)
    );

    t.after(async () => {
        await new Promise(resolve =>
            server.close(resolve)
        );

        rmSync(dir, {
            recursive: true,
            force: true
        });
    });

    const origin =
        `http://127.0.0.1:${server.address().port}`;

    attachStagingFrontend({
        server,
        directory: dir,
        allowedOrigin: origin
    });

    await t.test("Root redirects to staging", async () => {
        const r = await fetch(origin, {
            redirect: "manual"
        });

        assert.equal(r.status, 302);

        assert.equal(
            r.headers.get("location"),
            "/cardano-staging"
        );
    });

    await t.test("React HTML is served", async () => {
        const r = await fetch(
            origin + "/cardano-staging"
        );

        assert.equal(r.status, 200);

        assert.match(
            await r.text(),
            /GAD staging/
        );

        assert.equal(
            r.headers.get("cache-control"),
            "no-store"
        );
    });

    await t.test("Frontend assets are served", async () => {
        const r = await fetch(
            origin + "/assets/index.js"
        );

        assert.equal(r.status, 200);

        assert.match(
            r.headers.get("content-type"),
            /javascript/
        );
    });

    await t.test("API reaches original handler", async () => {
        const r = await fetch(
            origin + "/api/v1/health"
        );

        assert.deepEqual(await r.json(), {
            api: true,
            route: "/api/v1/health"
        });
    });

    await t.test("Private files are blocked", async () => {
        for (const route of [
            "/private.json",
            "/.env",
            "/assets/../private.json"
        ]) {
            const r = await fetch(origin + route);

            assert.equal(r.status, 404);
        }
    });

    await t.test("Demo pages are unavailable", async () => {
        const r = await fetch(origin + "/officer");

        assert.equal(r.status, 404);
    });

    await t.test("Static POST is blocked", async () => {
        const r = await fetch(
            origin + "/cardano-staging",
            { method: "POST" }
        );

        assert.equal(r.status, 405);
    });
});
