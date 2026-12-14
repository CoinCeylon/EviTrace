import {
    createStagingAuth
} from "./staging-auth.mjs";

import {
    createWalletAuthorization
} from "./wallet-authorization.mjs";

export function createStagingRuntime({
    db,
    deployment,
    bindings,
    allowedOrigin,
    clock = Date.now
}) {
    const authService = createStagingAuth({
        db,
        clock
    });

    const walletAuthorization =
        createWalletAuthorization({
            deployment,
            bindings,
            clock,

            resolveSession:
                authService.resolveSession
        });

    return Object.freeze({
        authService,
        walletAuthorization,

        authenticate:
            authService.authenticate,

        allowedOrigin
    });
}
