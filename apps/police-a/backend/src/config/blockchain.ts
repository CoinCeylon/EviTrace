import fs from 'node:fs';
import path from 'node:path';
import {
    createCardanoProvider,
    createTransactionBuilder,
    type CardanoDeploymentConfig,
    type DeployedInstitution,
} from '@evitrace/blockchain-sdk';

let cachedDeployment: CardanoDeploymentConfig | null = null;

export function isBlockchainConfigured(): boolean {
    const projectId = process.env.BLOCKFROST_PROJECT_ID;
    const deploymentPath = resolveDeploymentPath();
    const treasuryAddress = process.env.CARDANO_TREASURY_ADDRESS;
    return Boolean(projectId && treasuryAddress && fs.existsSync(deploymentPath));
}

export function getBlockfrostProjectId(): string {
    const projectId = process.env.BLOCKFROST_PROJECT_ID;
    if (!projectId) {
        throw new Error('BLOCKFROST_PROJECT_ID environment variable does not exists.)');
    }
    return projectId;
}

export function getCardanoProvider() {
    return createCardanoProvider(getBlockfrostProjectId());
}

export function createCardanoBuilder() {
    const evaluator = process.env.CARDANO_TX_EVALUATOR === 'scalus' ? 'scalus' : 'blockfrost';
    return createTransactionBuilder(getBlockfrostProjectId(), { evaluator });
}

function resolveDeploymentPath(): string {
    const configured = process.env.CARDANO_DEPLOYMENT_PATH || './cardano-deployment.json';
    return path.resolve(process.cwd(), configured);
}

export function getCardanoDeployment(): CardanoDeploymentConfig {
    if (cachedDeployment) {
        return cachedDeployment;
    }

    const deploymentPath = resolveDeploymentPath();
    if (!fs.existsSync(deploymentPath)) {
        throw new Error (
            `Cardano deployment config not found at ${deploymentPath}. Set CARDANO_DEPLOYMENY_PATH`
        );
    }

    const raw = fs.readFileSync(deploymentPath, 'utf-8');
    cachedDeployment = JSON.parse(raw) as CardanoDeploymentConfig;
    return cachedDeployment;
}

export function getLocalSdkInstitutionId(): string {
    const explicit = process.env.CARDANO_INSTITUTION_ID;
    if (explicit) {
        return explicit.trim().toLowerCase();
    }
    const envId = process.env.INSTITUTION_ID || 'POLICE_A';
    return envId.trim().toLowerCase().replace(/_/g, '-');
}

export function getLocalDeployedInstitution(): DeployedInstitution {
    const deployment = getCardanoDeployment();
    const targetId = getLocalSdkInstitutionId();
    const institution = deployment.institutions.find(
        (item) => item.id.toLowerCase() === targetId
    );

    if (!institution) {
        throw new Error (
            `INSTITUTION_ID '${targetId}' not found in Cardano deployment configuration`
        );
    }
    return institution;
}

export function getTreasuryAddress(): string {
    const address = process.env.CARDANO_TREASURY_ADDRESS;
    if (!address) {
        throw new Error(
            `CARDANO_TREASURY_ADDRESS environment variable does not exists.`
        );
    }
    return address
}
