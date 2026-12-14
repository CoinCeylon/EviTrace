import type {
    AuthorizationPrivateState,
    AdministratorPrivateState,
    ActorPrivateState,
    MerkleMembershipPath,
} from "./types.js";


// Minimum context required by our witness functions.

interface PrivateWitnessContext {
    privateState: AuthorizationPrivateState;
}


// Validate private byte values.

function assertByteLength(
    value: Uint8Array,
    length: number,
    name: string
): void {

    if (
        !(value instanceof Uint8Array) ||
        value.length !== length
    ) {

        throw new Error(
            `${name} must contain ${length} bytes`
        );
    }
}


// Require administrator private state.

function requireAdministrator(
    context: PrivateWitnessContext
): AdministratorPrivateState {

    const state = context.privateState;

    if (state.kind !== "administrator") {

        throw new Error(
            "Administrator private state required"
        );
    }

    return state;
}


// Require actor private state.

function requireActor(
    context: PrivateWitnessContext
): ActorPrivateState {

    const state = context.privateState;

    if (state.kind !== "actor") {

        throw new Error(
            "Actor private state required"
        );
    }

    return state;
}


// Private witnesses used by the Compact contract.

export const authorizationWitnesses = {

    administratorSecret(
        context: PrivateWitnessContext
    ): [AuthorizationPrivateState, Uint8Array] {

        const state =
            requireAdministrator(context);

        assertByteLength(
            state.administratorSecret,
            32,
            "Administrator secret"
        );

        return [
            state,
            state.administratorSecret,
        ];
    },


    actorSecret(
        context: PrivateWitnessContext
    ): [AuthorizationPrivateState, Uint8Array] {

        const state =
            requireActor(context);

        assertByteLength(
            state.credential.secret,
            32,
            "Actor credential secret"
        );

        return [
            state,
            state.credential.secret,
        ];
    },


    actorPaymentKeyHash(
        context: PrivateWitnessContext
    ): [AuthorizationPrivateState, Uint8Array] {

        const state =
            requireActor(context);

        assertByteLength(
            state.credential.paymentKeyHash,
            28,
            "Cardano payment key hash"
        );

        return [
            state,
            state.credential.paymentKeyHash,
        ];
    },


    actorMerklePath(
        context: PrivateWitnessContext
    ): [
        AuthorizationPrivateState,
        MerkleMembershipPath
    ] {

        const state =
            requireActor(context);

        return [
            state,
            state.membershipPath,
        ];
    },
};