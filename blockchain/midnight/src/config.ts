import type {
    MidnightNetworkConfig,
} from "./types.js";


function validateUrl(
    value: string,
    protocols: readonly string[],
    name: string
): string {

    let url: URL;

    try {

        url = new URL(value);

    } catch {

        throw new Error(
            `Invalid ${name}`
        );
    }

    if (!protocols.includes(url.protocol)) {

        throw new Error(
            `Unsupported protocol for ${name}`
        );
    }

    if (url.username || url.password) {

        throw new Error(
            `${name} must not contain credentials`
        );
    }

    return value;
}


// Validate Midnight network configuration.

export function createMidnightNetworkConfig(
    config: MidnightNetworkConfig
): MidnightNetworkConfig {

    const networkId = config.networkId.trim();

    if (!networkId) {

        throw new Error(
            "Midnight network ID is required"
        );
    }

    return {

        networkId,

        indexerUrl: validateUrl(
            config.indexerUrl,
            ["https:", "http:"],
            "Midnight indexer URL"
        ),

        indexerWebSocketUrl: validateUrl(
            config.indexerWebSocketUrl,
            ["wss:", "ws:"],
            "Midnight indexer WebSocket URL"
        ),

        proofServerUrl: validateUrl(
            config.proofServerUrl,
            ["https:", "http:"],
            "Midnight proof server URL"
        ),
    };
}