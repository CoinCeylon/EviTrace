import {
    readFileSync,
    lstatSync
} from "node:fs";

import path from "node:path";

const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2"
};

export function attachStagingFrontend({
    server,
    directory,
    allowedOrigin,
    peerHandler,
    integrationHandler
}) {
    const origin = new URL(allowedOrigin);
    const dist = path.resolve(directory);

    const index = path.join(dist, "index.html");

    if (!lstatSync(index).isFile()) {
        throw new Error(
            "Build the GAD frontend first"
        );
    }

    const handlers = server.listeners("request");

    if (handlers.length !== 1) {
        throw new Error(
            "Expected one backend request handler"
        );
    }

    const apiHandler = handlers[0];

    server.removeListener("request", apiHandler);

    server.on("request", (req, res) => {
        res.setHeader(
            "X-Content-Type-Options", "nosniff"
        );

        res.setHeader(
            "Referrer-Policy", "no-referrer"
        );

        res.setHeader(
            "X-Frame-Options", "DENY"
        );

        res.setHeader(
            "Cache-Control", "no-store"
        );

        if (
            req.headers.host !== origin.host ||
            !req.url?.startsWith("/") ||
            req.url.startsWith("//")
        ) {
            res.writeHead(403);
            return res.end("Request denied");
        }

        let pathname;

        try {
            const url = new URL(
                req.url,
                origin
            );

            if (url.origin !== origin.origin) {
                throw new Error("Invalid origin");
            }

            pathname = url.pathname;

        } catch {
            res.writeHead(400);
            return res.end("Invalid request URL");
        }

        if (pathname.startsWith("/api/inter-institution/") || pathname.startsWith("/api/oversight/")) {
            if (peerHandler) return peerHandler(req,res);
            res.writeHead(404);
            return res.end();
        }
        if (pathname.startsWith("/integration/v1/") && typeof integrationHandler === "function") {
            return integrationHandler(req,res);
        }
        if (pathname.startsWith("/api/v1/")) {
            return apiHandler(req, res);
        }

        if (req.method !== "GET") {
            res.writeHead(405);
            return res.end("Method not allowed");
        }

        if (pathname === "/") {
            res.writeHead(302, {
                Location: "/cardano-staging"
            });

            return res.end();
        }

        let file;

        if (
            pathname === "/cardano-staging" ||
            pathname === "/cardano-staging/"
        ) {
            file = index;

        } else if (
            /^\/assets\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/
                .test(pathname) &&
            Object.hasOwn(mime, path.extname(pathname))
        ) {
            file = path.join(dist, pathname.slice(1));

        } else {
            res.writeHead(404);
            return res.end("Route unavailable");
        }

        try {
            if (!lstatSync(file).isFile()) {
                throw new Error("Invalid file");
            }

            const content = readFileSync(file);

            res.writeHead(200, {
                "Content-Type":
                    mime[path.extname(file)]
            });

            return res.end(content);

        } catch {
            res.writeHead(404);
            return res.end(
                "Frontend resource unavailable"
            );
        }
    });
}
