import test from "node:test";

import assert from "node:assert/strict";

import {
    CredentialRegistry,
    MERKLE_TREE_DEPTH,
} from "../dist/index.js";

import {
    Institution,
    Role,
    Operation,
    generateBytes,
    createCredential,
    getCredentialCommitment,
    getOperationId,
    createTestEnvironment,
} from "./helpers/contract-test-environment.mjs";


// T29 - Valid private membership proof.

test("T29: Accept valid private Merkle membership", async () => {

    const env = await createTestEnvironment();

    const actor = env.actors.policeAOfficer;

    const path = env.getMembershipPath(actor);

    const commitment = generateBytes();

    await env.initiate(
        actor,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE,
        path
    );

    const operationId = getOperationId(
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    assert.equal(
        env.getLedger().initiatedOperations.member(
            operationId
        ),
        true
    );
});


// T30 - Incorrect membership path.

test("T30: Reject modified Merkle membership path", async () => {

    const env = await createTestEnvironment();

    const actor = env.actors.policeAOfficer;

    const path = structuredClone(
        env.getMembershipPath(actor)
    );

    path.path[0].sibling.field ^= 1n;

    await assert.rejects(

        () => env.initiate(
            actor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE,
            path
        ),

        /Unauthorized credential/
    );
});


// T31 - Credential and leaf mismatch.

test("T31: Reject another actor's membership path", async () => {

    const env = await createTestEnvironment();

    const path = env.getMembershipPath(
        env.actors.policeBOfficer
    );

    await assert.rejects(

        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE,
            path
        ),

        /Credential does not match Merkle leaf/
    );
});


// T32 - Revoked credential and stale path.

test("T32: Reject revoked credential using old Merkle path", async () => {

    const env = await createTestEnvironment();

    const actor = env.actors.policeAOfficer;

    const oldPath = env.getMembershipPath(actor);

    await env.revoke(actor);

    await assert.rejects(

        () => env.initiate(
            actor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE,
            oldPath
        ),

        /Unauthorized credential/
    );
});


// T33 - Refreshed membership path.

test("T33: Accept active credential with refreshed path", async () => {

    const env = await createTestEnvironment();

    const actor = env.actors.policeAOfficer;

    const oldPath = env.getMembershipPath(actor);

    await env.revoke(
        env.actors.policeASupervisor
    );

    const commitment = generateBytes();

    await assert.rejects(

        () => env.initiate(
            actor,
            commitment,
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE,
            oldPath
        ),

        /Unauthorized credential/
    );

    const newPath = env.getMembershipPath(actor);

    await env.initiate(
        actor,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE,
        newPath
    );

    assert.equal(
        env.getLedger().initiatedOperations.size(),
        1n
    );
});


// T34 - Unauthorized Merkle root update.

test("T34: Reject unauthorized credential root update", async () => {

    const env = await createTestEnvironment();

    const previousRoot =
        env.getLedger().credentialRoot;

    const previousVersion =
        env.getLedger().credentialRegistryVersion;

    const candidate =
        CredentialRegistry.restoreRegistry(
            env.registry.exportRegistry()
        );

    const actor = createCredential(
        Institution.POLICE_A,
        Role.OFFICER
    );

    candidate.registerCredential(
        getCredentialCommitment(actor)
    );

    await assert.rejects(

        () => env.updateRoot(
            candidate.getRoot(),
            env.invalidAdministratorSecret
        ),

        /Unauthorized administrator/
    );

    assert.deepEqual(
        env.getLedger().credentialRoot,
        previousRoot
    );

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        previousVersion
    );
});


// T35 - Duplicate root update.

test("T35: Reject unchanged credential root", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(

        () => env.updateRoot(
            env.registry.getRoot()
        ),

        /Credential root has not changed/
    );
});


// T36 - Registry version tracking.

test("T36: Increment version on registry changes", async () => {

    const env = await createTestEnvironment(false);

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        0n
    );

    await env.register(
        env.actors.policeAOfficer
    );

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        1n
    );

    await env.revoke(
        env.actors.policeAOfficer
    );

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        2n
    );
});


// T37 - Registry persistence and deterministic restoration.

test("T37: Restore registry root and membership paths", async () => {

    const env = await createTestEnvironment();

    const snapshot =
        env.registry.exportRegistry();

    const serialized =
        JSON.stringify(snapshot);

    const restored =
        CredentialRegistry.restoreRegistry(
            JSON.parse(serialized)
        );

    assert.equal(
        restored.size,
        env.registry.size
    );

    assert.deepEqual(
        restored.getRoot(),
        env.registry.getRoot()
    );

    const actor = env.actors.policeAOfficer;

    const commitment =
        getCredentialCommitment(actor);

    const path =
        restored.getMembershipPath(commitment);

    assert.equal(
        path.path.length,
        MERKLE_TREE_DEPTH
    );

    assert.deepEqual(
        path.leaf,
        commitment
    );

    await env.initiate(
        actor,
        generateBytes(),
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE,
        path
    );
});


// T38 - Preserve historical authorization.

test("T38: Preserve existing authorization after revocation", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await env.approve(
        env.actors.policeASupervisor,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    const operationId = getOperationId(
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await env.revoke(
        env.actors.policeAOfficer
    );

    await env.revoke(
        env.actors.policeASupervisor
    );

    const state = env.getLedger();

    assert.equal(
        state.initiatedOperations.member(
            operationId
        ),
        true
    );

    assert.equal(
        state.approvedOperations.member(
            operationId
        ),
        true
    );

    assert.equal(
        state.usedAuthorizations.size(),
        2n
    );
});