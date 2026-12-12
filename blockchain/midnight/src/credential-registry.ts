import {
    StateBoundedMerkleTree,
    CompactTypeBytes,
    CompactTypeMerkleTreeDigest,
    CompactTypeMerkleTreePath,
} from "@midnight-ntwrk/compact-runtime";


import {
    MERKLE_TREE_DEPTH,
    MERKLE_TREE_CAPACITY,
} from "./types.js";


import type {
    MerkleTreeDigest,
    MerkleMembershipPath,
    CredentialRegistrySnapshot,
    CredentialRegistryEntry,
} from "./types.js";


// Compact-compatible leaf descriptor.

const leafDescriptor = new CompactTypeBytes(32);


// Compact-compatible membership path descriptor.

const pathDescriptor = new CompactTypeMerkleTreePath(
    MERKLE_TREE_DEPTH,
    leafDescriptor
);


// Validate a credential commitment.

function assertCommitment(
    commitment: Uint8Array
): void {

    if (
        !(commitment instanceof Uint8Array) ||
        commitment.length !== 32
    ) {
        throw new Error(
            "Credential commitment must contain 32 bytes"
        );
    }
}


// Convert a commitment into its canonical storage key.

function commitmentToHex(
    commitment: Uint8Array
): string {

    assertCommitment(commitment);

    return Buffer.from(commitment).toString("hex");
}


// Decode a stored credential commitment.

function commitmentFromHex(
    commitment: string
): Uint8Array {

    if (!/^[0-9a-fA-F]{64}$/.test(commitment)) {
        throw new Error("Invalid credential commitment");
    }

    return new Uint8Array(
        Buffer.from(commitment, "hex")
    );
}


// Encode a credential for the Midnight Merkle Tree.

function encodeLeaf(
    commitment: Uint8Array
) {

    assertCommitment(commitment);

    return {
        value: leafDescriptor.toValue(commitment),

        alignment: leafDescriptor.alignment(),
    };
}


// Off-chain registry of active credentials.

export class CredentialRegistry {

    private entries: Map<number, string>;

    private tree: StateBoundedMerkleTree;


    constructor() {

        this.entries = new Map();

        this.tree = new StateBoundedMerkleTree(
            MERKLE_TREE_DEPTH
        );
    }


    // Rebuild the Merkle Tree from active entries.

    private buildTree(
        entries: Map<number, string>
    ): StateBoundedMerkleTree {

        let tree = new StateBoundedMerkleTree(
            MERKLE_TREE_DEPTH
        );

        for (const [index, commitment] of entries) {

            tree = tree.update(
                BigInt(index),

                encodeLeaf(
                    commitmentFromHex(commitment)
                )
            );
        }

        return tree.rehash();
    }


    // Replace registry state after a successful rebuild.

    private replaceEntries(
        entries: Map<number, string>
    ): void {

        const updatedTree = this.buildTree(entries);

        this.entries = entries;

        this.tree = updatedTree;
    }


    // Locate an active credential.

    private findIndex(
        commitment: Uint8Array
    ): number | undefined {

        const hex = commitmentToHex(commitment);

        for (const [index, value] of this.entries) {

            if (value === hex) {
                return index;
            }
        }

        return undefined;
    }


    // Check whether a credential is active.

    hasCredential(
        commitment: Uint8Array
    ): boolean {

        return this.findIndex(commitment) !== undefined;
    }


    // Obtain the number of active credentials.

    get size(): number {

        return this.entries.size;
    }


    // Register a new credential commitment.

    registerCredential(
        commitment: Uint8Array
    ): number {

        const hex = commitmentToHex(commitment);

        if (this.hasCredential(commitment)) {

            throw new Error(
                "Credential already registered"
            );
        }

        if (
            this.entries.size >= MERKLE_TREE_CAPACITY
        ) {

            throw new Error(
                "Credential registry is full"
            );
        }

        let index = 0;

        while (this.entries.has(index)) {
            index++;
        }

        const updatedEntries = new Map(this.entries);

        updatedEntries.set(index, hex);

        this.replaceEntries(updatedEntries);

        return index;
    }


    // Revoke an active credential.

    revokeCredential(
        commitment: Uint8Array
    ): void {

        const index = this.findIndex(commitment);

        if (index === undefined) {

            throw new Error(
                "Credential not registered"
            );
        }

        const updatedEntries = new Map(this.entries);

        updatedEntries.delete(index);

        this.replaceEntries(updatedEntries);
    }


    // Return the Compact-compatible Merkle root.

    getRoot(): MerkleTreeDigest {

        const encodedRoot = this.tree.root();

        if (encodedRoot === undefined) {
            throw new Error(
                "Failed to obtain credential Merkle root"
            );
        }

        return CompactTypeMerkleTreeDigest.fromValue(
            [...encodedRoot.value]
        );
    }


    // Generate a Compact-compatible membership path.

    getMembershipPath(
        commitment: Uint8Array
    ): MerkleMembershipPath {

        const index = this.findIndex(commitment);

        if (index === undefined) {

            throw new Error(
                "Credential not registered"
            );
        }

        const encodedPath = this.tree.pathForLeaf(
            BigInt(index),

            encodeLeaf(commitment)
        );

        return pathDescriptor.fromValue(
            [...encodedPath.value]
        );
    }


    // Export active registry entries for persistence.

    exportRegistry(): CredentialRegistrySnapshot {

        const entries: CredentialRegistryEntry[] =
            Array.from(
                this.entries,

                ([index, commitment]) => ({
                    index,
                    commitment,
                })
            );

        entries.sort(
            (left, right) => left.index - right.index
        );

        return {
            depth: MERKLE_TREE_DEPTH,
            entries,
        };
    }


    // Restore a registry from persisted entries.

    static restoreRegistry(
        snapshot: CredentialRegistrySnapshot
    ): CredentialRegistry {

        if (snapshot.depth !== MERKLE_TREE_DEPTH) {

            throw new Error(
                "Invalid credential registry depth"
            );
        }

        const registry = new CredentialRegistry();

        const entries = new Map<number, string>();

        const commitments = new Set<string>();

        for (const entry of snapshot.entries) {

            if (
                !Number.isInteger(entry.index) ||
                entry.index < 0 ||
                entry.index >= MERKLE_TREE_CAPACITY
            ) {

                throw new Error(
                    "Invalid credential leaf index"
                );
            }

            if (entries.has(entry.index)) {

                throw new Error(
                    "Duplicate credential leaf index"
                );
            }

            const commitment = commitmentToHex(
                commitmentFromHex(entry.commitment)
            );

            if (commitments.has(commitment)) {

                throw new Error(
                    "Duplicate credential commitment"
                );
            }

            commitments.add(commitment);

            entries.set(
                entry.index,
                commitment
            );
        }

        registry.replaceEntries(entries);

        return registry;
    }
}