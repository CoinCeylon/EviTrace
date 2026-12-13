import { attachStagingFrontend } from "./blockchain/staging-frontend.mjs";
import { fileURLToPath } from "node:url";
import { createGad } from "./server.mjs";

import {
    openPersistentStaging,
    DEFAULT_STAGING_DIR
} from "./blockchain/staging-persistence.mjs";

// Restrict newly created files to the local user.

process.umask(0o077);

const directory =
    process.env.GAD_CARDANO_DATA_DIR ||
    DEFAULT_STAGING_DIR;

const port = Number(
    process.env.GAD_CARDANO_PORT || 5180
);

if (
    !Number.isSafeInteger(port) ||
    port < 1024 ||
    port > 65535
) {
    throw new Error("Invalid staging port");
}

const origin = `http://127.0.0.1:${port}`;

let persistent;
let app;

try {
    persistent = openPersistentStaging({
        directory,
        allowedOrigin: origin,
        releasePolicy: "CARDANO_ONLY"
    });

    app = await createGad({
        mode: "cardano-staging",
        cardanoRuntime: persistent.runtime
    });

    attachStagingFrontend({
        server: app.server,
        directory: fileURLToPath(
            new URL("../frontend/dist/", import.meta.url)
        ),
        allowedOrigin: origin
    });

    await new Promise((resolve, reject) => {
        app.server.once("error", reject);
        app.server.listen(port, "127.0.0.1", resolve);
    });

    console.log("GAD Cardano staging");
    console.log("URL:", origin);
    console.log("Database: persistent SQLite");
    console.log("Blockchain: not connected");
    console.log("Operational transactions: disabled");

    let closing = false;

    async function shutdown() {
        if (closing) return;
        closing = true;

        try {
            await app.close();
        } finally {
            persistent.close();
        }
    }

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);

} catch {
    if (app) await app.close();
    if (persistent) persistent.close();

    console.error(
        "Staging startup failed. Check trusted " +
        "configuration, file permissions and port."
    );

    process.exitCode = 1;
}
