import {
    FetchZkConfigProvider,
} from "@midnight-ntwrk/midnight-js-fetch-zk-config-provider";

import type {
    AuthorizationCircuitId,
} from "./providers.js";


// Create a browser-compatible ZK artifact provider.

export function createAuthorizationBrowserZkConfigProvider(
    artifactBaseUrl: string
) {

    const url = new URL(artifactBaseUrl);

    if (
        url.protocol !== "http:" &&
        url.protocol !== "https:"
    ) {

        throw new Error(
            "Invalid ZK artifact URL"
        );
    }

    return new FetchZkConfigProvider<
        AuthorizationCircuitId
    >(
        url.toString(),
        {
            fetchFunc: globalThis.fetch.bind(globalThis),
        }
    );
}


// Verify the availability and integrity of compiled artifacts.

export async function verifyAuthorizationArtifacts(
    provider: FetchZkConfigProvider<
        AuthorizationCircuitId
    >
) {

    const runtimeVersion =
        await provider.getArtifactRuntimeVersion();

    const circuits: AuthorizationCircuitId[] = [

        "updateCredentialRoot",

        "proveInitiation",

        "proveApproval",
    ];

    for (const circuit of circuits) {

        await provider.getVerifierKey(circuit);

        await provider.getProverKey(circuit);

        await provider.getZKIR(circuit);
    }

    return {

        runtimeVersion,

        verifiedCircuits: circuits,
    };
}