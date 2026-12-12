export const MERKLE_TREE_DEPTH = 8;

export const MERKLE_TREE_CAPACITY =
    2 ** MERKLE_TREE_DEPTH;


export const Institution = {
    POLICE_A: 0n,
    POLICE_B: 1n,
    GAD: 2n,
} as const;


export const Role = {
    OFFICER: 0n,
    SUPERVISOR: 1n,
    EXAMINER: 2n,
} as const;


export const Operation = {
    REGISTER_EVIDENCE: 0n,
    INITIATE_TRANSFER: 1n,
    ACCEPT_TRANSFER: 2n,
    ASSIGN_EXAMINER: 3n,
    RECORD_REPORT: 4n,
} as const;


export interface AuthorizationCredential {
    secret: Uint8Array;
    paymentKeyHash: Uint8Array;
    institutionId: bigint;
    role: bigint;
}


export interface MerkleTreeDigest {
    field: bigint;
}


export interface MerkleMembershipPath {
    leaf: Uint8Array;

    path: {
        sibling: MerkleTreeDigest;
        goes_left: boolean;
    }[];
}


export interface CredentialRegistryEntry {
    index: number;
    commitment: string;
}


export interface CredentialRegistrySnapshot {
    depth: number;
    entries: CredentialRegistryEntry[];
}

// Private state available during contract administration.

export interface AdministratorPrivateState {
    kind: "administrator";

    administratorSecret: Uint8Array;
}


// Private state available during actor authorization.

export interface ActorPrivateState {
    kind: "actor";

    credential: AuthorizationCredential;

    membershipPath: MerkleMembershipPath;
}


// Private state used by the Midnight contract.

export type AuthorizationPrivateState =
    | AdministratorPrivateState
    | ActorPrivateState;


// Wallet-independent network configuration.

export interface MidnightNetworkConfig {
    networkId: string;

    indexerUrl: string;

    indexerWebSocketUrl: string;

    proofServerUrl: string;
}