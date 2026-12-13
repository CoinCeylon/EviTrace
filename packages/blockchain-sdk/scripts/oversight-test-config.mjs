import {
    createEvidenceAssetId,
    toAssetUnit,
} from "../dist/index.js";

import {
    createTestWallets,
} from "./preprod-test-environment.mjs";

import {
    createTestDeployment,
} from "./preprod-test-deployment.mjs";


// Reuse the original Preprod test environment.

const wallets = await createTestWallets();

const configuration =
    await createTestDeployment(wallets);


// Existing deployment configuration.

export const deployment =
    configuration.deployment;


// Reconstruct the previously registered Evidence NFT.

export const assetId = createEvidenceAssetId(
    deployment.evidence.policyId,
    configuration.policeEvidenceSeed
);

export const assetUnit = toAssetUnit(assetId);