import {
    deployContract,
} from "@midnight-ntwrk/midnight-js-contracts";

import {
    createCompiledAuthorizationContract,
} from "./contract.js";

import type {
    AuthorizationProviders,
} from "./providers.js";

import type {
    AdministratorPrivateState,
    MerkleTreeDigest,
} from "./types.js";

import {
    findDeployedContract,
} from "@midnight-ntwrk/midnight-js-contracts";

import type {
    AuthorizationPrivateState,
} from "./types.js";


// Configuration for a new authorization contract.

export interface AuthorizationDeploymentOptions {

    administratorSecret: Uint8Array;

    initialCredentialRoot: MerkleTreeDigest;

    privateStateId: string;

    artifactPath?: string;
}


// Deploy the EviTrace private authorization contract.

export async function deployAuthorizationContract(
    providers: AuthorizationProviders,

    options: AuthorizationDeploymentOptions
) {

    if (
        !(options.administratorSecret instanceof Uint8Array) ||
        options.administratorSecret.length !== 32
    ) {

        throw new Error(
            "Administrator secret must contain 32 bytes"
        );
    }

    if (!options.privateStateId.trim()) {

        throw new Error(
            "Private state ID is required"
        );
    }

    console.info(
        "[Midnight] Creating compiled contract binding"
    );

    const compiledContract =
        createCompiledAuthorizationContract(
            options.artifactPath
        );

    console.info(
        "[Midnight] Compiled contract binding created"
    );

    const initialPrivateState:
        AdministratorPrivateState = {

            kind: "administrator",

            administratorSecret:
                options.administratorSecret,
        };

        console.info(
            "[Midnight] Calling SDK deployContract()"
        );

    return deployContract(

        providers,

        {

            compiledContract,

            privateStateId:
                options.privateStateId,

            initialPrivateState,

            args: [
                options.initialCredentialRoot,
            ],
        }
    );
}


// Type representing the deployed contract.

export type DeployedAuthorizationContract =
    Awaited<
        ReturnType<
            typeof deployAuthorizationContract
        >
    >;

// Configuration for connecting to an existing contract.

export interface AuthorizationConnectionOptions {

    contractAddress: string;

    privateStateId: string;

    privateState: AuthorizationPrivateState;

    artifactPath?: string;
}


// Connect an actor to the deployed authorization contract.

export async function connectAuthorizationContract(
    providers: AuthorizationProviders,

    options: AuthorizationConnectionOptions
) {

    const compiledContract =
        createCompiledAuthorizationContract(
            options.artifactPath
        );

    return findDeployedContract(

        providers,

        {

            compiledContract,

            contractAddress:
                options.contractAddress,

            privateStateId:
                options.privateStateId,

            initialPrivateState:
                options.privateState,
        }
    );
}


export type ConnectedAuthorizationContract =
    Awaited<
        ReturnType<
            typeof connectAuthorizationContract
        >
    >;


export type AuthorizationContractHandle =
    | DeployedAuthorizationContract
    | ConnectedAuthorizationContract;