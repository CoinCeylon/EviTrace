import {
    NodeZkConfigProvider,
} from "@midnight-ntwrk/midnight-js-node-zk-config-provider";

import {
    fileURLToPath,
} from "node:url";

import type {
    AuthorizationCircuitId,
} from "./providers.js";


// Resolve the generated Compact artifact directory.

export function getAuthorizationArtifactDirectory(): string {

    return fileURLToPath(

        new URL(
            "../contracts/managed/private-authorization/",
            import.meta.url
        )
    );
}


// Create the filesystem-based ZK configuration provider.

export function createAuthorizationNodeZkConfigProvider(
    directory: string =
        getAuthorizationArtifactDirectory()
) {

    return new NodeZkConfigProvider<
        AuthorizationCircuitId
    >(directory);
}