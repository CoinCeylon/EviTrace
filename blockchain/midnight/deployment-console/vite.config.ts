import { defineConfig } from "vite";

import wasm from "vite-plugin-wasm";

import topLevelAwait from
    "vite-plugin-top-level-await";

import { fileURLToPath } from "node:url";

import { nodePolyfills } from "vite-plugin-node-polyfills";


export default defineConfig({

    root: fileURLToPath(
        new URL(".", import.meta.url)
    ),

    plugins: [
        nodePolyfills({
            include: [
                "buffer",
                "process",
            ],
            globals: {
                Buffer: true,
                global: true,
                process: true,
            },
            protocolImports: true,
        }),

        wasm(),

        topLevelAwait(),
    ],

    publicDir: fileURLToPath(
        new URL("../contracts/managed/", import.meta.url)
    ),

    server: {

        host: "127.0.0.1",

        port: 5175,

        strictPort: true,

        fs: {

            allow: [
                fileURLToPath(
                    new URL("../../../", import.meta.url)
                ),
            ],
        },
    },

    optimizeDeps: {

        include: [
            "object-inspect",
            "@midnight-ntwrk/compact-runtime > object-inspect",
        ],

        exclude: [
            "@midnight-ntwrk/compact-runtime",
            "@midnightntwrk/ledger-v9",
        ],
    },

    build: {

        target: "esnext",
    },
});