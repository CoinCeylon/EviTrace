import test from "node:test";

import assert from "node:assert/strict";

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


// T01 - Initialize administrator.

test("T01: Initialize contract administrator", async () => {

    const env = await createTestEnvironment(false);

    const state = env.getLedger();

    assert.equal(
        state.administratorCommitment.length,
        32
    );

    assert.equal(
        env.registry.size,
            0
    );

    assert.deepEqual(
        state.credentialRoot,
        env.registry.getRoot()
    );

    assert.equal(
        state.credentialRegistryVersion,
        0n
    );

    assert.equal(
        state.initiatedOperations.size(),
        0n
    );

    assert.equal(
        state.approvedOperations.size(),
        0n
    );
});


// T02 - Register credential.

test("T02: Administrator registers credential", async () => {

    const env = await createTestEnvironment(false);

    const actor = env.actors.policeAOfficer;

    await env.register(actor);

    assert.equal(
        env.registry.hasCredential(
            getCredentialCommitment(actor)
        ),
        true
    );

    assert.deepEqual(
        env.getLedger().credentialRoot,
        env.registry.getRoot()
    );

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        1n
    );
});


// T03 - Unauthorized registration.

test("T03: Reject unauthorized administrator", async () => {

    const env = await createTestEnvironment(false);

    await assert.rejects(
        () => env.register(
            env.actors.policeAOfficer,
            env.invalidAdministratorSecret
        ),
        /Unauthorized administrator/
    );
});


// T04 - Duplicate credential.

test("T04: Reject duplicate credential registration", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.register(env.actors.policeAOfficer),
        /Credential already registered/
    );
});


// T05 - Valid initiation.

test("T05: Police Officer initiates transfer", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    const operationId = getOperationId(
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    assert.equal(
        env.getLedger().initiatedOperations.member(
            operationId
        ),
        true
    );
});


// T06 - Valid supervisor approval.

test("T06: Supervisor approves initiated operation", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    await env.approve(
        env.actors.policeASupervisor,
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    const operationId = getOperationId(
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    assert.equal(
        env.getLedger().approvedOperations.member(
            operationId
        ),
        true
    );
});


// T07 - Unregistered actor.

test("T07: Reject unregistered actor", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.unauthorizedActor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T08 - Revoked actor.

test("T08: Reject revoked actor", async () => {

    const env = await createTestEnvironment();

    await env.revoke(env.actors.policeAOfficer);

    await assert.rejects(
        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T09 - Officer attempts supervisor approval.

test("T09: Reject Officer acting as Supervisor", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await assert.rejects(
        () => env.approve(
            env.actors.policeAOfficer,
            commitment,
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T10 - Approval before initiation.

test("T10: Reject approval before initiation", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.approve(
            env.actors.policeASupervisor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.INITIATE_TRANSFER
        ),
        /Operation has not been initiated/
    );
});


// T11 - Cross-institution approval.

test("T11: Reject Supervisor from another institution", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.INITIATE_TRANSFER
    );

    await assert.rejects(
        () => env.approve(
            env.actors.policeBSupervisor,
            commitment,
            Institution.POLICE_A,
            Operation.INITIATE_TRANSFER
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T12 - Duplicate initiation.

test("T12: Reject duplicate initiation", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    const initiate = () => env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await initiate();

    await assert.rejects(
        initiate,
        /Operation already initiated/
    );
});


// T13 - Duplicate approval.

test("T13: Reject duplicate approval", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.policeAOfficer,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    const approve = () => env.approve(
        env.actors.policeASupervisor,
        commitment,
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await approve();

    await assert.rejects(
        approve,
        /Operation already approved/
    );
});


// T14 - Different operation commitment.

test("T14: Reject approval for unrelated operation", async () => {

    const env = await createTestEnvironment();

    await env.initiate(
        env.actors.policeAOfficer,
        generateBytes(),
        Institution.POLICE_A,
        Operation.REGISTER_EVIDENCE
    );

    await assert.rejects(
        () => env.approve(
            env.actors.policeASupervisor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Operation has not been initiated/
    );
});


// T15 - GAD registration.

test("T15: Reject evidence registration by GAD", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.gadOfficer,
            generateBytes(),
            Institution.GAD,
            Operation.REGISTER_EVIDENCE
        ),
        /Only Police can register evidence/
    );
});


// T16 - Police examiner assignment.

test("T16: Reject examiner assignment by Police", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            Institution.POLICE_A,
            Operation.ASSIGN_EXAMINER
        ),
        /Operation require/
    );
});


// T17 - Police report recording.

test("T17: Reject report recording by Police", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            Institution.POLICE_A,
            Operation.RECORD_REPORT
        ),
        /Operation require/
    );
});


// T18 - GAD examiner assignment.

test("T18: GAD Officer initiates examiner assignment", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.gadOfficer,
        commitment,
        Institution.GAD,
        Operation.ASSIGN_EXAMINER
    );

    const operationId = getOperationId(
        commitment,
        Institution.GAD,
        Operation.ASSIGN_EXAMINER
    );

    assert.equal(
        env.getLedger().initiatedOperations.member(
            operationId
        ),
        true
    );
});


// T19 - Examiner report recording.

test("T19: GAD Examiner initiates report recording", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    await env.initiate(
        env.actors.gadExaminer,
        commitment,
        Institution.GAD,
        Operation.RECORD_REPORT
    );

    const operationId = getOperationId(
        commitment,
        Institution.GAD,
        Operation.RECORD_REPORT
    );

    assert.equal(
        env.getLedger().initiatedOperations.member(
            operationId
        ),
        true
    );
});


// T20 - Officer attempts examiner operation.

test("T20: Reject GAD Officer recording report", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.gadOfficer,
            generateBytes(),
            Institution.GAD,
            Operation.RECORD_REPORT
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T21 - Invalid institution.

test("T21: Reject invalid institution identifier", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            3n,
            Operation.REGISTER_EVIDENCE
        ),
        /Invalid institution/
    );
});


// T22 - Invalid operation type.

test("T22: Reject invalid operation type", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.initiate(
            env.actors.policeAOfficer,
            generateBytes(),
            Institution.POLICE_A,
            5n
        ),
        /Invalid operation/
    );
});


// T23 - Incorrect credential secret.

test("T23: Reject incorrect credential secret", async () => {

    const env = await createTestEnvironment();

    const actor = {
        ...env.actors.policeAOfficer,
        secret: generateBytes(32),
    };

    await assert.rejects(
        () => env.initiate(
            actor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T24 - Incorrect wallet identity.

test("T24: Reject incorrect payment key hash", async () => {

    const env = await createTestEnvironment();

    const actor = {
        ...env.actors.policeAOfficer,
        paymentKeyHash: generateBytes(28),
    };

    await assert.rejects(
        () => env.initiate(
            actor,
            generateBytes(),
            Institution.POLICE_A,
            Operation.REGISTER_EVIDENCE
        ),
        /Unauthorized credential|Credential does not match Merkle leaf/
    );
});


// T25 - Valid revocation.

test("T25: Administrator revokes credential", async () => {

    const env = await createTestEnvironment();

    const actor = env.actors.policeAOfficer;

    await env.revoke(actor);

    assert.equal(
        env.registry.hasCredential(
            getCredentialCommitment(actor)
        ),
        false
    );

    assert.equal(
        env.registry.size,
        6
    );

    assert.deepEqual(
        env.getLedger().credentialRoot,
        env.registry.getRoot()
    );

    assert.equal(
        env.getLedger().credentialRegistryVersion,
        8n
    );
});


// T26 - Unauthorized revocation.

test("T26: Reject unauthorized credential revocation", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.revoke(
            env.actors.policeAOfficer,
            env.invalidAdministratorSecret
        ),
        /Unauthorized administrator/
    );
});


// T27 - Nonexistent credential.

test("T27: Reject revocation of nonexistent credential", async () => {

    const env = await createTestEnvironment();

    await assert.rejects(
        () => env.revoke(
            env.actors.unauthorizedActor
        ),
        /Credential not registered/
    );
});


// T28 - Complete authorization state.

test("T28: Verify complete operation authorization state", async () => {

    const env = await createTestEnvironment();

    const commitment = generateBytes();

    const institutionId = Institution.GAD;

    const operationType = Operation.RECORD_REPORT;

    await env.initiate(
        env.actors.gadExaminer,
        commitment,
        institutionId,
        operationType
    );

    await env.approve(
        env.actors.gadSupervisor,
        commitment,
        institutionId,
        operationType
    );

    const operationId = getOperationId(
        commitment,
        institutionId,
        operationType
    );

    const state = env.getLedger();

    assert.equal(
        state.initiatedOperations.member(operationId),
        true
    );

    assert.equal(
        state.approvedOperations.member(operationId),
        true
    );

    assert.equal(
        state.initiatedOperations.size(),
        1n
    );

    assert.equal(
        state.approvedOperations.size(),
        1n
    );

    assert.equal(
        state.usedAuthorizations.size(),
        2n
    );

    assert.equal(
        env.registry.size,
        7
    );

    assert.deepEqual(
        state.credentialRoot,
        env.registry.getRoot()
    );

    assert.equal(
        state.credentialRegistryVersion,
        7n
    );
});