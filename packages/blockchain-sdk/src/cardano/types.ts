// EviTrace cardano domain types
export type HexString = string;

export type VerificationKeyHash = HexString;

export type PolicyId = HexString;

export type AssetName = HexString;

export type Commitment = HexString;

// Cardano transaction output reference

export interface OutputReference {
    transactionId: HexString;
    outputIndex: number;
}

// Institutional configuration

export enum InstitutionKind {
    Police = 0,
    GovernmentAnalyst = 1,
}

export interface Institution {
    kind: InstitutionKind;
    treasury: VerificationKeyHash;
    registryPolicyId: PolicyId;
    registryAssetName: AssetName;
}

// Supervisor registry

export interface SupervisorRegistryParameters {
    administrator: VerificationKeyHash;
    treasury: VerificationKeyHash;
    seed: OutputReference;
}

export interface SupervisorRegistryDatum {
    supervisor: VerificationKeyHash;
    version: bigint;
}

export type RegistryMintAction = {
    type: "InitializeRegistry";
};

export type RegistrySpendAction = {
    type: "UpdateSupervisor";
    newSupervisor: VerificationKeyHash;
}

// Evidence Validator

export interface EvidenceValidatorParameters {
    institutions: Institution[];
}

export interface EvidenceAssetId {
    policyId: PolicyId;
    assetName: AssetName;
}

export interface EvidenceDatum {
    assetName: AssetName;
    caseLinkCommitment: Commitment;
    evidenceCommitment: Commitment;
    custodian: VerificationKeyHash;
    assignedExaminer: VerificationKeyHash | null;
    pendingRecipient: VerificationKeyHash | null;
    reportCommitment: Commitment | null;
    eventCommitment: Commitment;
    version: bigint;
}

// Evidence minting actions

export type EvidenceMintAction = {
    type: "RegisterEvidence";
    seed: OutputReference;
    officer: VerificationKeyHash;
};

// Evidence spending actions

export type EvidenceSpendAction = | {
    type: "InitiateTransfer";
    officer: VerificationKeyHash;
    recipient: VerificationKeyHash;
    eventCommitment: Commitment;
}

| {
    type: "AcceptTransfer";
    officer: VerificationKeyHash;
    eventCommitment: Commitment;
}

| {
    type: "AssignExaminer";
    officer: VerificationKeyHash;
    examiner: VerificationKeyHash;
    eventCommitment: Commitment;
}

| {
    type: "RecordReport";
    examiner: VerificationKeyHash;
    reportCommitment: Commitment;
    eventCommitment: Commitment;
};

// Parameterized cardani contract configuration
export type CardanoNetworkId = 0 | 1;

export interface ParameterizedContract {
    script: {
        code: HexString;
        version: "V3";
    };

    policyId: PolicyId;
    address: string;
    networkId: CardanoNetworkId;
}

export interface SupervisorRegistryContract extends ParameterizedContract {
    registryAssetName: AssetName;
    registryAssetUnit: string;
}

// Cardano deployment configuration
export type CardanoNetwork = "preprod" | "preview" | "mainnet";

export interface InstitutionDeploymentInput extends SupervisorRegistryParameters {
    id: string;
    kind: InstitutionKind;
}

export interface CardanoDeploymentInput {
    network: CardanoNetwork;
    institutions: InstitutionDeploymentInput[];
}

export interface DeployedInstitution {
    id: string;
    administrator: VerificationKeyHash;
    seed: OutputReference;
    institution: Institution;
    registry: SupervisorRegistryContract;
}

export interface CardanoDeploymentConfig {
    network: CardanoNetwork;
    networkId: CardanoNetworkId;
    institutions: DeployedInstitution[];
    evidence: ParameterizedContract;
}