import { MAX_PRIVATE_JSON_BYTES } from "./confidential-records.mjs";
import http from "node:http";

export function createCardanoApi({
    walletAuthorization,
    authenticate,
    allowedOrigin,
    authService,
    operationApi,
    liveActions,
    registryActions,
    workspaceApi,
    confidentialApi,
    evidenceDraftApi
} = {}) {
    if (
        typeof walletAuthorization?.issue !== "function" ||
        typeof walletAuthorization?.verify !== "function" ||
        typeof authenticate !== "function" ||
        typeof allowedOrigin !== "string"
    ) {
        throw new Error(
            "Trusted Cardano runtime configuration required"
        );
    }

    const origin = new URL(allowedOrigin);

    if (
        !["http:", "https:"].includes(origin.protocol) ||
        origin.origin !== allowedOrigin
    ) {
        throw new Error("Invalid application origin");
    }

    if (authService && (
        typeof authService.login !== "function" ||
        typeof authService.logout !== "function" ||
        authService.cookieName !== "gad_cardano_session"
    )) {
        throw new Error(
            "Invalid staging authentication service"
        );
    }

    const loginPath = "/api/v1/auth/login";
    const mePath = "/api/v1/auth/me";
    const logoutPath = "/api/v1/auth/logout";

    const secureCookie =
        origin.protocol === "https:"
            ? "; Secure"
            : "";

    function sessionCookie(token, maxAge) {
        return authService.cookieName + "=" +
            token +
            "; HttpOnly; SameSite=Strict; Path=/" +
            "; Max-Age=" + maxAge +
            secureCookie;
    }

    function json(res, status, data) {
        res.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        });

        res.end(JSON.stringify(data));
    }

    function fail(status, message) {
        const error = new Error(message);
        error.status = status;
        throw error;
    }

    function exactKeys(value, expected) {
        return (
            value !== null &&
            typeof value === "object" &&
            !Array.isArray(value) &&
            JSON.stringify(Object.keys(value).sort()) ===
                JSON.stringify([...expected].sort())
        );
    }

    async function readJson(req, maxBytes = 81920) {
        if (
            !/^application\/json(?:;|$)/i.test(
                req.headers["content-type"] || ""
            )
        ) {
            fail(415, "JSON required");
        }

        const chunks = [];
        let size = 0;

        for await (const chunk of req) {
            size += chunk.length;

            if (size > maxBytes) {
                fail(413, "Request too large");
            }

            chunks.push(chunk);
        }

        try {
            return JSON.parse(
                Buffer.concat(chunks).toString("utf8")
            );
        } catch {
            fail(400, "Invalid JSON");
        }
    }

    const challengePath =
        "/api/v1/cardano/wallet/challenge";

    const verifyPath =
        "/api/v1/cardano/wallet/verify";

    const server = http.createServer(async (req, res) => {
        try {
            const pathname = new URL(
                req.url,
                "http://localhost"
            ).pathname;

            if (
                pathname === "/api/v1/health" &&
                req.method === "GET"
            ) {
                return json(res, 200, {
                    status: "ok",
                    mode: "cardano-staging",
                    cardano: liveActions?"preprod-configured":"not-connected",
                    operational: !!liveActions,
                    simulation: false
                });
            }

            if (
                authService &&
                req.method === "POST" &&
                req.headers.origin !== allowedOrigin
            ) {
                fail(403, "Cross-origin request denied");
            }

            // Ports are distinct origins even when the browser calls them same-site.
            if (
                (req.headers.origin && req.headers.origin !== allowedOrigin) ||
                ["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])
            ) {
                fail(403, "Cross-origin request denied");
            }

            if (
                authService &&
                pathname === loginPath
            ) {
                if (req.method !== "POST") {
                    fail(405, "Method not allowed");
                }

                const body = await readJson(req);

                if (!exactKeys(body, ["user", "password"])) {
                    fail(400, "Invalid login request");
                }

                // A successful replacement login must invalidate the prior cookie session.
                const previous = await authenticate(req);
                const result = authService.login({
                    userId: body.user,
                    password: body.password,
                    ip: req.socket.remoteAddress
                });

                if (previous?.sessionId) {
                    walletAuthorization.revoke?.(previous);
                    authService.logout(previous.sessionId);
                }

                res.setHeader(
                    "Set-Cookie",
                    sessionCookie(
                        result.token,
                        Math.floor(
                            authService.sessionTtlMs / 1000
                        )
                    )
                );

                return json(res, 200, {
                    user: result.session.userId,
                    role: result.session.role,
                    exp: result.session.expiresAt
                });
            }

            if (
                authService &&
                [mePath, logoutPath].includes(pathname)
            ) {
                const expectedMethod =
                    pathname === mePath
                        ? "GET"
                        : "POST";

                if (req.method !== expectedMethod) {
                    fail(405, "Method not allowed");
                }

                const session =
                    await authenticate(req);

                if (
                    typeof session?.userId !== "string" ||
                    typeof session?.sessionId !== "string"
                ) {
                    fail(401, "Sign in again");
                }

                if (pathname === logoutPath) {
                    const body = await readJson(req);

                    if (!exactKeys(body, [])) {
                        fail(400, "Unexpected logout fields");
                    }

                    walletAuthorization.revoke?.(session);
                    authService.logout(
                        session.sessionId
                    );

                    res.setHeader(
                        "Set-Cookie",
                        sessionCookie("", 0)
                    );

                    return json(res, 200, {
                        ok: true
                    });
                }

                return json(res, 200, {
                    user: session.userId,
                    role: session.role,
                    exp: session.expiresAt
                });
            }

            if (pathname === "/api/v1/cardano/capabilities") {
                if (req.method !== "GET") fail(405, "Method not allowed");
                if (req.headers.origin && req.headers.origin !== allowedOrigin) fail(403, "Cross-origin request denied");
                const session = await authenticate(req);
                if (typeof session?.userId !== "string" || typeof session?.sessionId !== "string") fail(401, "Sign in again");
                return json(res, 200, {
                    operationQueue: typeof operationApi?.listOperations === "function",
                    frontendSigning: operationApi?.frontendSigningEnabled === true,
                    ...(liveActions?{livePreprod:true,delivery:liveActions.delivery}:{}),
                    registryActions: !!registryActions
                });
            }

            const livePath=pathname.match(/^\/api\/v1\/cardano\/live\/([A-Za-z0-9_-]{1,128})\/(prepare|submit|reconcile|deliver)$/)
            if(livePath&&liveActions){
                if(req.method!=='POST')fail(405,'Method not allowed')
                if(req.headers.origin!==allowedOrigin||req.headers['sec-fetch-site']==='cross-site')fail(403,'Origin denied')
                const session=await authenticate(req)
                if(!session?.userId||!session.sessionId)fail(401,'Sign in again')
                const [,id,action]=livePath
                const input=await readJson(req)
                if(action==='prepare'?!exactKeys(input,[]):(!exactKeys(input,['transactionId'])||
                    typeof input.transactionId!=='string'||!/^[a-f0-9]{64}$/.test(input.transactionId)))fail(400,'Invalid request')
                try{return json(res,200,await liveActions.execute(session,id,action,input.transactionId))}
                catch{fail(409,'Request incomplete. Reload status and reconcile before any retry.')}
            }
            const draftPath = pathname.match(/^\/api\/v1\/cardano\/drafts\/([A-Za-z0-9_-]{1,128})(?:\/(accept|assign|report))?$/);
            if (draftPath) {
                const [,transferId,action]=draftPath;
                if (req.method !== (action ? "POST" : "GET")) fail(405,"Method not allowed");
                if ((req.headers.origin && req.headers.origin !== allowedOrigin) || (action && req.headers.origin !== allowedOrigin) || req.headers["sec-fetch-site"] === "cross-site") fail(403,"Cross-origin request denied");
                const session=await authenticate(req);
                if (typeof session?.userId !== "string" || typeof session?.sessionId !== "string") fail(401,"Sign in again");
                if (!evidenceDraftApi) fail(503,"Draft services unavailable");
                const result=action ? await evidenceDraftApi.create(session,transferId,action,await readJson(req)) : await evidenceDraftApi.get(session,transferId)
                return json(res,200,liveActions?{...result,preparationEnabled:true}:result)
            }
            const privatePath = pathname.match(/^\/api\/v1\/cardano\/confidential\/([A-Za-z0-9_-]{1,128})(?:\/(inspection|reject|findings|report|review|pdf)(?:\/([1-9][0-9]{0,8}))?)?$/);
            if (privatePath) {
                const [,transferId,action,documentVersion] = privatePath;
                if ((action === "pdf") !== !!documentVersion) fail(404,"Route unavailable");
                const reading = !action || action === "pdf";
                if (req.method !== (reading ? "GET" : "POST")) fail(405,"Method not allowed");
                if ((req.headers.origin && req.headers.origin !== allowedOrigin) ||
                    (!reading && req.headers.origin !== allowedOrigin) || req.headers["sec-fetch-site"] === "cross-site") fail(403,"Cross-origin request denied");
                const session = await authenticate(req);
                if (typeof session?.userId !== "string" || typeof session?.sessionId !== "string") fail(401,"Sign in again");
                if (!confidentialApi) fail(503,"Confidential storage is not configured");
                if (!action) return json(res,200,await confidentialApi.get(session,transferId));
                if (action === "pdf") return json(res,200,await confidentialApi.getPdf(session,transferId,Number(documentVersion)));
                const input = await readJson(req,action === "report" ? MAX_PRIVATE_JSON_BYTES : 81920);
                return json(res,200,await confidentialApi.change(session,transferId,action,input));
            }

            const workspacePath = pathname === "/api/v1/cardano/workspace";
            const examinationPath = pathname.match(/^\/api\/v1\/cardano\/examinations\/([A-Za-z0-9_-]{1,128})\/(start|complete)$/);
            if (workspaceApi && (workspacePath || examinationPath)) {
                if (req.method !== (workspacePath ? "GET" : "POST")) fail(405,"Method not allowed");
                if ((req.headers.origin && req.headers.origin !== allowedOrigin) ||
                    (!workspacePath && req.headers.origin !== allowedOrigin)) fail(403,"Cross-origin request denied");
                const session = await authenticate(req);
                if (typeof session?.userId !== "string" || typeof session?.sessionId !== "string") fail(401,"Sign in again");
                if (workspacePath) return json(res,200,await workspaceApi.getWorkspace(session));
                if (!exactKeys(await readJson(req),[])) fail(400,"Unexpected examination fields");
                return json(res,200,await workspaceApi.changeExamination(session,examinationPath[1],examinationPath[2]));
            }

            const registryCreate =
                pathname === "/api/v1/cardano/registry/requests";

            const registryPrepare = pathname.match(
                /^\/api\/v1\/cardano\/registry\/requests\/([A-Za-z0-9_-]{1,128})\/prepare$/
            );

            if (
                registryActions &&
                (registryCreate || registryPrepare)
            ) {
                if (req.method !== "POST") {
                    fail(405, "Method not allowed");
                }

                if (
                    req.headers.origin !== allowedOrigin ||
                    req.headers["sec-fetch-site"] === "cross-site"
                ) {
                    fail(403, "Cross-origin request denied");
                }

                const session = await authenticate(req);

                if (
                    typeof session?.userId !== "string" ||
                    typeof session?.sessionId !== "string"
                ) {
                    fail(401, "Sign in again");
                }

                let grant;

                try {
                    grant =
                        await walletAuthorization.requireVerified(
                            session
                        );
                } catch {
                    fail(403, "Verified wallet required");
                }

                if (
                    grant?.userId !== session.userId ||
                    grant.role !== "admin"
                ) {
                    fail(403, "Administrator required");
                }

                const input = await readJson(req);

                if (registryCreate) {
                    if (
                        !exactKeys(input, [
                            "operationId",
                            "operationType",
                            "targetKeyHash"
                        ]) ||
                        !["INITIALIZE_REGISTRY",
                          "REPLACE_SUPERVISOR"].includes(
                            input.operationType
                        ) ||
                        typeof input.operationId !== "string" ||
                        !/^[A-Za-z0-9_-]{1,128}$/.test(
                            input.operationId
                        ) ||
                        typeof input.targetKeyHash !== "string" ||
                        !/^[a-f0-9]{56}$/.test(
                            input.targetKeyHash
                        )
                    ) {
                        fail(400, "Invalid Registry request");
                    }

                    let result;

                    try {
                        result = await registryActions.create(
                            session,
                            input
                        );
                    } catch {
                        fail(409, "Registry request unavailable");
                    }

                    return json(res, 200, result);
                }

                if (!exactKeys(input, [])) {
                    fail(400, "Unexpected preparation fields");
                }

                let result;

                try {
                    result = await registryActions.prepare(
                        session,
                        registryPrepare[1]
                    );
                } catch {
                    fail(409, "Registry preparation unavailable");
                }

                return json(res, 200, result);
            }

            if (pathname === "/api/v1/cardano/operations" &&
                typeof operationApi?.listOperations === "function") {
                if (req.method !== "GET") fail(405, "Method not allowed");
                if (req.headers.origin && req.headers.origin !== allowedOrigin) {
                    fail(403, "Cross-origin request denied");
                }
                const session = await authenticate(req);
                if (typeof session?.userId !== "string" ||
                    typeof session?.sessionId !== "string") fail(401, "Sign in again");
                return json(res, 200, await operationApi.listOperations(session));
            }

            const operationMatch = pathname.match(
                /^\/api\/v1\/cardano\/operations\/([A-Za-z0-9_-]{1,128})(\/witness)?$/
            );

            if (operationApi && operationMatch) {
                const operationId = operationMatch[1];
                const isWitness = !!operationMatch[2];

                if (
                    req.method !==
                    (isWitness ? "POST" : "GET")
                ) {
                    fail(405, "Method not allowed");
                }

                if (
                    isWitness &&
                    req.headers.origin !== allowedOrigin
                ) {
                    fail(403, "Cross-origin request denied");
                }

                if (
                    req.headers.origin &&
                    req.headers.origin !== allowedOrigin
                ) {
                    fail(403, "Cross-origin request denied");
                }

                const session = await authenticate(req);

                if (
                    typeof session?.userId !== "string" ||
                    typeof session?.sessionId !== "string"
                ) {
                    fail(401, "Sign in again");
                }

                if (isWitness) {
                    const input = await readJson(req);

                    if (!exactKeys(input, ["witnessCbor"])) {
                        fail(400, "Unexpected witness fields");
                    }

                    return json(
                        res,
                        200,
                        await operationApi.addWitness(
                            session,
                            operationId,
                            input
                        )
                    );
                }

                return json(
                    res,
                    200,
                    await operationApi.getOperation(
                        session,
                        operationId
                    )
                );
            }

            // Explicit allowlist.
            // No existing demo route can execute here.

            if (pathname === "/api/v1/cardano/wallet/revoke" && typeof walletAuthorization.revoke === "function") {
                if (req.method !== "POST") fail(405, "Method not allowed");
                if (req.headers.origin !== allowedOrigin) fail(403, "Cross-origin request denied");
                const session = await authenticate(req);
                if (typeof session?.userId !== "string" || typeof session?.sessionId !== "string") fail(401, "Sign in again");
                if (!exactKeys(await readJson(req), [])) fail(400, "Unexpected revoke fields");
                walletAuthorization.revoke(session);
                return json(res, 200, {ok:true});
            }
            if (
                ![challengePath, verifyPath]
                    .includes(pathname)
            ) {
                fail(404, "Route unavailable");
            }

            if (req.method !== "POST") {
                fail(405, "Method not allowed");
            }

            if (
                (
                    req.headers.origin &&
                    req.headers.origin !== allowedOrigin
                ) ||
                req.headers["sec-fetch-site"] === "cross-site"
            ) {
                fail(403, "Cross-origin request denied");
            }

            const session = await authenticate(req);

            if (
                typeof session?.userId !== "string" ||
                typeof session?.sessionId !== "string"
            ) {
                fail(401, "Sign in again");
            }

            const body = await readJson(req);

            if (pathname === challengePath) {
                if (!exactKeys(body, [])) {
                    fail(400, "Unexpected challenge fields");
                }

                let challenge;

                try {
                    challenge =
                        await walletAuthorization.issue(
                            session
                        );
                } catch {
                    fail(403, "Wallet authorization unavailable");
                }

                return json(res, 200, challenge);
            }

            if (
                !exactKeys(body, ["challengeId", "proof"]) ||
                typeof body.challengeId !== "string" ||
                !/^[a-f0-9]{64}$/.test(body.challengeId) ||
                !exactKeys(body.proof, ["key", "signature"])
            ) {
                fail(400, "Invalid wallet proof request");
            }

            let grant;

            try {
                grant = await walletAuthorization.verify(
                    session,
                    body
                );
            } catch {
                fail(403, "Wallet ownership verification failed");
            }

            // Never return internal session tokens.

            return json(res, 200, {
                verified: true,
                userId: grant.userId,
                role: grant.role,
                address: grant.address,
                paymentKeyHash: grant.paymentKeyHash,
                verifiedAt: grant.verifiedAt,
                expiresAt: grant.expiresAt
            });

        } catch (error) {
            const status =
                Number.isInteger(error.status)
                    ? error.status
                    : 500;

            if (!res.headersSent) {
                return json(res, status, {
                    error: status === 500
                        ? "Internal server error"
                        : error.message
                });
            }

            res.end();
        }
    });

    return {
        server,
        mode: "cardano-staging",

        async close() {
            if (server.listening) {
                await new Promise(resolve =>
                    server.close(resolve)
                );
            }
        }
    };
}
