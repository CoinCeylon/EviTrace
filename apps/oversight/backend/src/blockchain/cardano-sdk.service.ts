
import fs from "node:fs";
import path from "node:path";
import {
  createCardanoAuditClient,
  type CardanoDeploymentConfig,
} from "@evitrace/blockchain-sdk";

let cachedClient:
  | ReturnType<typeof createCardanoAuditClient>
  | undefined;

function loadDeployment(): CardanoDeploymentConfig {
  const candidates = [
    process.env.CARDANO_DEPLOYMENT_PATH
      ? path.resolve(process.env.CARDANO_DEPLOYMENT_PATH)
      : "",
    path.resolve(
      process.cwd(),
      "deployments/cardano-deployment.json"
    ),
    path.resolve(
      process.cwd(),
      "../../../deployments/cardano-deployment.json"
    ),
  ];

  const file = candidates.find(
    (candidate) => candidate && fs.existsSync(candidate)
  );

  if (!file && !process.env.CARDANO_DEPLOYMENT_JSON) {
    throw new Error("Cardano deployment configuration missing.");
  }

  const raw = process.env.CARDANO_DEPLOYMENT_JSON
    || fs.readFileSync(file!, "utf8");

  const deployment = JSON.parse(raw);

  if (
    deployment.network !== "preprod" ||
    deployment.networkId !== 0 ||
    !Array.isArray(deployment.institutions) ||
    deployment.institutions.length === 0 ||
    !deployment.evidence
  ) {
    throw new Error("Invalid Cardano Preprod deployment.");
  }

  return deployment as CardanoDeploymentConfig;
}

export function getCardanoAuditor() {
  if (cachedClient) return cachedClient;

  const projectId =
    process.env.BLOCKFROST_PROJECT_ID?.trim();

  if (!projectId) {
    throw new Error("Blockfrost project ID is missing.");
  }

  cachedClient = createCardanoAuditClient({
    projectId,
    deployment: loadDeployment(),
    minimumConfirmations: 1,
  });

  return cachedClient;
}

export function serializeCardanoResult(value: unknown) {
  return JSON.parse(
    JSON.stringify(value, (_, item) =>
      typeof item === "bigint"
        ? item.toString()
        : item
    )
  );
}
