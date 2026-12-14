export type ProviderConnectivity =
  | "NOT_CONFIGURED"
  | "CONFIGURED_NOT_CHECKED"
  | "REACHABLE"
  | "UNAVAILABLE"
  | "AUTHENTICATION_FAILURE"
  | "RATE_LIMITED";

export interface ProviderTransaction {
  txHash: string;
  block: string | null;
  blockHeight: number | null;
  slot: number | null;
  confirmations: number | null;
  metadata: unknown[];
  outputs: unknown[];
}

export interface ProviderResult {
  state: "FOUND" | "NOT_FOUND" | "NETWORK_MISMATCH" | "PROVIDER_ERROR";
  connectivity: ProviderConnectivity;
  transaction: ProviderTransaction | null;
  reason: string;
}

export interface ReadOnlyBlockchainProvider {
  network: "preprod";
  type: "blockfrost";
  connectivity: ProviderConnectivity;
  lookupTransaction(txHash: string): Promise<ProviderResult>;
}

const approvedEndpoints = new Set([
  "https://cardano-preprod.blockfrost.io/api/v0",
]);

export function configuredCardanoNetwork(): "preprod" {
  const configured = process.env.CARDANO_NETWORK?.trim().toLowerCase();
  return configured === "preview" ? "preprod" : "preprod";
}

export function createOversightBlockchainProvider(): ReadOnlyBlockchainProvider {
  const projectId = process.env.BLOCKFROST_PROJECT_ID?.trim();
  const endpoint = process.env.BLOCKFROST_API_URL?.trim() ||
    "https://cardano-preprod.blockfrost.io/api/v0";
  const configured = !!projectId && approvedEndpoints.has(endpoint);

  return {
    network: "preprod",
    type: "blockfrost",
    connectivity: configured ? "CONFIGURED_NOT_CHECKED" : "NOT_CONFIGURED",
    async lookupTransaction(txHash: string): Promise<ProviderResult> {
      if (!configured) {
        return {
          state: "PROVIDER_ERROR",
          connectivity: "NOT_CONFIGURED",
          transaction: null,
          reason: "Cardano provider credentials or approved endpoint are not configured.",
        };
      }
      if (!/^[a-f0-9]{64}$/i.test(txHash)) {
        return {
          state: "PROVIDER_ERROR",
          connectivity: "CONFIGURED_NOT_CHECKED",
          transaction: null,
          reason: "Invalid Cardano transaction hash format.",
        };
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const response = await fetch(
          `${endpoint}/txs/${encodeURIComponent(txHash)}`,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              project_id: projectId,
            },
            signal: controller.signal,
          },
        );
        if (response.status === 401 || response.status === 403) {
          return {
            state: "PROVIDER_ERROR",
            connectivity: "AUTHENTICATION_FAILURE",
            transaction: null,
            reason: "Provider authentication failed.",
          };
        }
        if (response.status === 429) {
          return {
            state: "PROVIDER_ERROR",
            connectivity: "RATE_LIMITED",
            transaction: null,
            reason: "Provider rate limit reached.",
          };
        }
        if (response.status === 404) {
          return {
            state: "NOT_FOUND",
            connectivity: "REACHABLE",
            transaction: null,
            reason: "Transaction was not found by the provider.",
          };
        }
        if (!response.ok) {
          return {
            state: "PROVIDER_ERROR",
            connectivity: "UNAVAILABLE",
            transaction: null,
            reason: `Provider returned HTTP ${response.status}.`,
          };
        }
        const data = await response.json() as Record<string, unknown>;
        return {
          state: "FOUND",
          connectivity: "REACHABLE",
          transaction: {
            txHash,
            block: typeof data.block === "string" ? data.block : null,
            blockHeight: typeof data.block_height === "number" ? data.block_height : null,
            slot: typeof data.slot === "number" ? data.slot : null,
            confirmations: typeof data.confirmations === "number" ? data.confirmations : null,
            metadata: [],
            outputs: [],
          },
          reason: "Transaction inclusion data retrieved.",
        };
      } catch (error: unknown) {
        const timedOut = error instanceof Error && error.name === "AbortError";
        return {
          state: "PROVIDER_ERROR",
          connectivity: "UNAVAILABLE",
          transaction: null,
          reason: timedOut ? "Provider request timed out." : "Provider request failed.",
        };
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
