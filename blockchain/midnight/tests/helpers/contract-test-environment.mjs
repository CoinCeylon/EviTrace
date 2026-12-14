import { randomBytes } from "node:crypto";

import {
    createConstructorContext,
    createCircuitContext,
    sampleContractAddress,
} from "@midnight-ntwrk/compact-runtime";

import {
    Contract,
    ledger,
    pureCircuits,
} from "../../contracts/managed/private-authorization/contract/index.js";

import {
    CredentialRegistry,
    Institution,
    Role,
    Operation,
    MERKLE_TREE_DEPTH,
} from "../../dist/index.js";


export {
    Institution,
    Role,
    Operation,
};


export function generateBytes(length = 32) {

    return new Uint8Array(
        randomBytes(length)
    );
}


export function createCredential(
    institutionId,
    role
) {

    return {
        secret: generateBytes(32),

        paymentKeyHash: generateBytes(28),

        institutionId,

        role,
    };
}


export function getCredentialCommitment(
    credential
) {

    return pureCircuits.deriveCredentialCommitment(
        credential.secret,
        credential.paymentKeyHash,
        credential.institutionId,
        credential.role
    );
}


export function getOperationId(
    operationCommitment,
    institutionId,
    operationType
) {

    return pureCircuits.deriveOperationId(
        operationCommitment,
        institutionId,
        operationType
    );
}


// Test-only invalid membership path.
// Allows negative tests to reach the Compact circuit.

function createInvalidMembershipPath(actor) {

    return {
        leaf: getCredentialCommitment(actor),

        path: Array.from(
            { length: MERKLE_TREE_DEPTH },

            () => ({
                sibling: {
                    field: 0n,
                },

                goes_left: true,
            })
        ),
    };
}


// Private witness implementations.

const witnesses = {

    administratorSecret(context) {

        return [
            context.privateState,

            context.privateState.administratorSecret,
        ];
    },


    actorSecret(context) {

        return [
            context.privateState,

            context.privateState.actor.secret,
        ];
    },


    actorPaymentKeyHash(context) {

        return [
            context.privateState,

            context.privateState.actor.paymentKeyHash,
        ];
    },


    actorMerklePath(context) {

        return [
            context.privateState,

            context.privateState.membershipPath,
        ];
    },
};


export class ContractTestEnvironment {

    constructor() {

        this.contract = new Contract(witnesses);

        this.registry = new CredentialRegistry();

        this.contractAddress =
            sampleContractAddress();

        this.coinPublicKey = "0".repeat(64);

        this.administratorSecret =
            generateBytes(32);

        this.invalidAdministratorSecret =
            generateBytes(32);

        this.actors = {

            policeAOfficer: createCredential(
                Institution.POLICE_A,
                Role.OFFICER
            ),

            policeASupervisor: createCredential(
                Institution.POLICE_A,
                Role.SUPERVISOR
            ),

            policeBOfficer: createCredential(
                Institution.POLICE_B,
                Role.OFFICER
            ),

            policeBSupervisor: createCredential(
                Institution.POLICE_B,
                Role.SUPERVISOR
            ),

            gadOfficer: createCredential(
                Institution.GAD,
                Role.OFFICER
            ),

            gadSupervisor: createCredential(
                Institution.GAD,
                Role.SUPERVISOR
            ),

            gadExaminer: createCredential(
                Institution.GAD,
                Role.EXAMINER
            ),

            unauthorizedActor: createCredential(
                Institution.POLICE_A,
                Role.OFFICER
            ),
        };
    }


    // Obtain the current path for an actor.

    getMembershipPath(actor) {

        return this.registry.getMembershipPath(
            getCredentialCommitment(actor)
        );
    }


    // Prepare private witnesses for local simulation.

    createPrivateState(
        actor,
        administratorSecret,
        membershipPath
    ) {

        const selectedActor =
            actor ?? this.actors.unauthorizedActor;

        const commitment =
            getCredentialCommitment(selectedActor);

        const selectedPath =
            membershipPath ??
            (
                this.registry.hasCredential(commitment)

                    ? this.registry.getMembershipPath(
                        commitment
                    )

                    : createInvalidMembershipPath(
                        selectedActor
                    )
            );

        return {

            administratorSecret:
                administratorSecret ??
                this.administratorSecret,

            actor: selectedActor,

            membershipPath: selectedPath,
        };
    }


    async initialize() {

        const context = createConstructorContext(
            this.createPrivateState(),

            this.coinPublicKey
        );

        const result =
            await this.contract.initialState(
                context,

                this.registry.getRoot()
            );

        this.contractState =
            result.currentContractState;

        return this;
    }


    async execute(
        circuitName,
        args,
        actor,
        administratorSecret,
        membershipPath
    ) {

        const context = createCircuitContext({

            circuitId: circuitName,

            contractAddress: this.contractAddress,

            coinPublicKeyOrZswapState:
                this.coinPublicKey,

            contractState: this.contractState,

            privateState: this.createPrivateState(
                actor,
                administratorSecret,
                membershipPath
            ),
        });

        const result =
            await this.contract.circuits[circuitName](
                context,
                ...args
            );

        this.contractState =
            result.context.callContext
                .currentQueryContext.state;

        return result;
    }


    getLedger() {

        return ledger(
            this.contractState.data ??
            this.contractState
        );
    }


    // Publish a new root to the contract.

    async updateRoot(
        root,
        administratorSecret = this.administratorSecret
    ) {

        return this.execute(
            "updateCredentialRoot",

            [root],

            undefined,

            administratorSecret
        );
    }


    // Register a credential and publish its new root.

    async register(
        actor,

        administratorSecret = this.administratorSecret
    ) {

        const candidate =
            CredentialRegistry.restoreRegistry(
                this.registry.exportRegistry()
            );

        candidate.registerCredential(
            getCredentialCommitment(actor)
        );

        const result = await this.updateRoot(
            candidate.getRoot(),

            administratorSecret
        );

        // Apply the off-chain change only on success.

        this.registry = candidate;

        return result;
    }


    // Revoke a credential and publish its new root.

    async revoke(
        actor,

        administratorSecret = this.administratorSecret
    ) {

        const candidate =
            CredentialRegistry.restoreRegistry(
                this.registry.exportRegistry()
            );

        candidate.revokeCredential(
            getCredentialCommitment(actor)
        );

        const result = await this.updateRoot(
            candidate.getRoot(),

            administratorSecret
        );

        this.registry = candidate;

        return result;
    }


    async initiate(
        actor,
        operationCommitment,
        institutionId,
        operationType,
        membershipPath
    ) {

        return this.execute(

            "proveInitiation",

            [
                operationCommitment,
                institutionId,
                operationType,
            ],

            actor,

            undefined,

            membershipPath
        );
    }


    async approve(
        actor,
        operationCommitment,
        institutionId,
        operationType,
        membershipPath
    ) {

        return this.execute(

            "proveApproval",

            [
                operationCommitment,
                institutionId,
                operationType,
            ],

            actor,

            undefined,

            membershipPath
        );
    }


    async registerAllActors() {

        for (
            const [name, actor]
            of Object.entries(this.actors)
        ) {

            if (name === "unauthorizedActor") {
                continue;
            }

            await this.register(actor);
        }

        return this;
    }
}


export async function createTestEnvironment(
    registerActors = true
) {

    const environment =
        new ContractTestEnvironment();

    await environment.initialize();

    if (registerActors) {

        await environment.registerAllActors();
    }

    return environment;
}