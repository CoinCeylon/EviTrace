import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import {
    createCardanoProvider,
    createTransactionBuilder,
    type CardanoDeploymentConfig,
    type DeployedInstitution,
} from '@evitrace/blockchain-sdk';

let cachedDeployment: CardanoDeploymentConfig | null = null;

export function isBlockchainConfigured(): boolean {
    const projectId = process.env.BLOCKFROST_PROJECT_ID;
    const treasuryAddress = process.env.CARDANO_TREASURY_ADDRESS;
    if (!projectId || !treasuryAddress) {
        return false;
    }
    if (process.env.CARDANO_DEPLOYMENT_JSON) {
        return true;
    }
    return resolveDeploymentPath() !== null;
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

function resolveDeploymentPath(): string | null {
    if (process.env.CARDANO_DEPLOYMENT_PATH) {
        const explicit = path.resolve(process.cwd(), process.env.CARDANO_DEPLOYMENT_PATH);
        return fs.existsSync(explicit) ? explicit : null;
    }

    const candidates = [
        path.resolve(__dirname, '../../../../../deployments/cardano-deployment.json'),
        path.resolve(__dirname, '../../../../../cardano-deployment.json'),
        path.resolve(process.cwd(), 'deployments/cardano-deployment.json'),
        path.resolve(process.cwd(), 'cardano-deployment.json'),
        path.resolve(process.cwd(), '../../deployments/cardano-deployment.json'),
        path.resolve(process.cwd(), '../../cardano-deployment.json'),
    ];

    return candidates.find((p) => fs.existsSync(p)) ?? null;
}

export function getCardanoDeployment(): CardanoDeploymentConfig {
    if (cachedDeployment) {
        return cachedDeployment;
    }

    const deploymentPath = resolveDeploymentPath();
    if (!deploymentPath) {
        throw new Error (
            'Cardano deployment config not found. Set CARDANO_DEPLOYMENT_PATH or place cardano-deployment.json at the repo root.'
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
