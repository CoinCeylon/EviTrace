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


// Institution identifiers.

export const Institution = Object.freeze({
    POLICE_A: 0n,
    POLICE_B: 1n,
    GAD: 2n,
});


// Role identifiers.

export const Role = Object.freeze({
    OFFICER: 0n,
    SUPERVISOR: 1n,
    EXAMINER: 2n,
});


// Operation identifiers.

export const Operation = Object.freeze({
    REGISTER_EVIDENCE: 0n,
    INITIATE_TRANSFER: 1n,
    ACCEPT_TRANSFER: 2n,
    ASSIGN_EXAMINER: 3n,
    RECORD_REPORT: 4n,
});


// Generate temporary random bytes.

export function generateBytes(length = 32) {
    return new Uint8Array(randomBytes(length));
}


// Create a temporary authorization credential.

export function createCredential(institutionId, role) {
    return {
        secret: generateBytes(32),
        paymentKeyHash: generateBytes(28),
        institutionId,
        role,
    };
}


// Generate the Compact-compatible credential commitment.

export function getCredentialCommitment(credential) {
    return pureCircuits.deriveCredentialCommitment(
        credential.secret,
        credential.paymentKeyHash,
        credential.institutionId,
        credential.role
    );
}


// Generate the Compact-compatible operation ID.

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
};


// Local contract execution environment.

export class ContractTestEnvironment {

    constructor() {

        this.contract = new Contract(witnesses);

        this.contractAddress = sampleContractAddress();

        // Dummy public key for local simulation only.
        this.coinPublicKey = "0".repeat(64);

        this.administratorSecret = generateBytes(32);

        this.invalidAdministratorSecret = generateBytes(32);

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


    // Construct private state for the current caller.

    createPrivateState(actor, administratorSecret) {
        return {
            administratorSecret:
                administratorSecret ?? this.administratorSecret,

            actor:
                actor ?? this.actors.unauthorizedActor,
        };
    }


    // Initialize the contract state.

    async initialize() {

        const privateState = this.createPrivateState();

        const context = createConstructorContext(
            privateState,
            this.coinPublicKey
        );

        const result = await this.contract.initialState(
            context
        );

        this.contractState = result.currentContractState;

        return this;
    }


    // Create a fresh execution context for each circuit.

    async execute(
        circuitName,
        args,
        actor,
        administratorSecret
    ) {

        const context = createCircuitContext({
            circuitId: circuitName,

            contractAddress: this.contractAddress,

            coinPublicKeyOrZswapState: this.coinPublicKey,

            contractState: this.contractState,

            privateState: this.createPrivateState(
                actor,
                administratorSecret
            ),
        });

        const result =
            await this.contract.circuits[circuitName](
                context,
                ...args
            );

        // Persist the state only after successful execution.

        this.contractState =
            result.context.callContext.currentQueryContext.state;

        return result;
    }


    // Retrieve the current decoded public ledger.

    getLedger() {
        return ledger(
            this.contractState.data ?? this.contractState
        );
    }


    // Register an actor credential.

    async register(
        actor,
        administratorSecret = this.administratorSecret
    ) {

        return this.execute(
            "registerCredential",
            [getCredentialCommitment(actor)],
            actor,
            administratorSecret
        );
    }


    // Revoke an actor credential.

    async revoke(
        actor,
        administratorSecret = this.administratorSecret
    ) {

        return this.execute(
            "revokeCredential",
            [getCredentialCommitment(actor)],
            actor,
            administratorSecret
        );
    }


    // Execute operation initiation.

    async initiate(
        actor,
        operationCommitment,
        institutionId,
        operationType
    ) {

        return this.execute(
            "proveInitiation",
            [
                operationCommitment,
                institutionId,
                operationType,
            ],
            actor
        );
    }


    // Execute supervisor approval.

    async approve(
        actor,
        operationCommitment,
        institutionId,
        operationType
    ) {

        return this.execute(
            "proveApproval",
            [
                operationCommitment,
                institutionId,
                operationType,
            ],
            actor
        );
    }


    // Register all valid test credentials.

    async registerAllActors() {

        for (const [name, actor] of Object.entries(this.actors)) {

            if (name === "unauthorizedActor") {
                continue;
            }

            await this.register(actor);
        }

        return this;
    }
}


// Create an initialized and optionally populated test environment.

export async function createTestEnvironment(
    registerActors = true
) {

    const environment = new ContractTestEnvironment();

    await environment.initialize();

    if (registerActors) {
        await environment.registerAllActors();
    }

    return environment;
}