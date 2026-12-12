import type {
    AuthorizationContractHandle,
} from "./deployment.js";

import type {
    MerkleTreeDigest,
} from "./types.js";

import {
    deriveOperationId,
} from "./contract.js";


// Public data identifying an authorization operation.

export interface AuthorizationOperation {

    operationCommitment: Uint8Array;

    institutionId: bigint;

    operationType: bigint;
}


// Validate operation inputs.

function validateOperation(
    operation: AuthorizationOperation
): void {

    if (
        !(operation.operationCommitment instanceof Uint8Array) ||

        operation.operationCommitment.length !== 32
    ) {

        throw new Error(
            "Operation commitment must contain 32 bytes"
        );
    }

    if (
        operation.institutionId < 0n ||
        operation.institutionId > 2n
    ) {

        throw new Error(
            "Invalid institution identifier"
        );
    }

    if (
        operation.operationType < 0n ||
        operation.operationType > 4n
    ) {

        throw new Error(
            "Invalid operation type"
        );
    }
}


// Update the active credential Merkle root.

export async function publishCredentialRoot(
    contract: AuthorizationContractHandle,

    newRoot: MerkleTreeDigest
) {

    return contract.callTx.updateCredentialRoot(
        newRoot
    );
}


// Submit an initiation authorization transaction.

export async function submitInitiationAuthorization(
    contract: AuthorizationContractHandle,

    operation: AuthorizationOperation
) {

    validateOperation(operation);

    const operationId = deriveOperationId(

        operation.operationCommitment,

        operation.institutionId,

        operation.operationType
    );

    const transaction =
        await contract.callTx.proveInitiation(

            operation.operationCommitment,

            operation.institutionId,

            operation.operationType
        );

    return {

        operationId,

        transaction,
    };
}


// Submit an approval authorization transaction.

export async function submitApprovalAuthorization(
    contract: AuthorizationContractHandle,

    operation: AuthorizationOperation
) {

    validateOperation(operation);

    const operationId = deriveOperationId(

        operation.operationCommitment,

        operation.institutionId,

        operation.operationType
    );

    const transaction =
        await contract.callTx.proveApproval(

            operation.operationCommitment,

            operation.institutionId,

            operation.operationType
        );

    return {

        operationId,

        transaction,
    };
}