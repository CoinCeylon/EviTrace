import * as CompiledContract from
    "@midnight-ntwrk/compact-js/effect/CompiledContract";

import {
    Contract,
    ledger,
    pureCircuits,
} from "../contracts/managed/private-authorization/contract/index.js";

import {
    authorizationWitnesses,
} from "./witnesses.js";

import type {
    AuthorizationPrivateState,
    AuthorizationCredential,
} from "./types.js";


// Strongly typed authorization contract.

export type AuthorizationContract =
    Contract<AuthorizationPrivateState>;


// Configure the compiled authorization contract.

export function createCompiledAuthorizationContract(
    artifactPath: string =
        "contracts/managed/private-authorization"
) {

    return CompiledContract.make(
        "evitrace-private-authorization",

        Contract<AuthorizationPrivateState>
    ).pipe(

        CompiledContract.withWitnesses(
            authorizationWitnesses
        ),

        CompiledContract.withCompiledFileAssets(
            artifactPath
        )
    );
}


// Derive an actor credential commitment.

export function deriveCredentialCommitment(
    credential: AuthorizationCredential
): Uint8Array {

    return pureCircuits.deriveCredentialCommitment(
        credential.secret,

        credential.paymentKeyHash,

        credential.institutionId,

        credential.role
    );
}


// Derive the public identifier of an operation.

export function deriveOperationId(
    operationCommitment: Uint8Array,

    institutionId: bigint,

    operationType: bigint
): Uint8Array {

    return pureCircuits.deriveOperationId(
        operationCommitment,

        institutionId,

        operationType
    );
}


// Export the generated ledger decoder.

export const decodeAuthorizationLedger = ledger;