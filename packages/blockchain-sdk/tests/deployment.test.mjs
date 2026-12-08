import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    createCardanoDeploymentConfig,
} from "../dist/index.js";

// Reusable deployment test fixture
function createDeploymentInput() {
    return {
        network: "preprod",
        institutions: [
            {
                id: "police-a",
                kind: InstitutionKind.Police,
                administrator: "11".repeat(28),
                treasury: "21".repeat(28),
                seed: {
                    transactionId: "31".repeat(32),
                    outputIndex: 0,
                },
            },
            {
                id: "police-b",
                kind: InstitutionKind.Police,
                administrator: "12".repeat(28),
                treasury: "22".repeat(28),
                seed: {
                    transactionId: "32".repeat(32),
                    outputIndex: 0,
                },
            },
            {
                id: "gad",
                kind: InstitutionKind.GovernmentAnalyst,
                administrator: "13".repeat(28),
                treasury: "23".repeat(28),
                seed: {
                    transactionId: "33".repeat(32),
                    outputIndex: 0,
                },
            },
        ],
    };
}

test("Generate complete deployment configuration", () => {
    const deployment = createCardanoDeploymentConfig(
        createDeploymentInput()
    );

    assert.equal(deployment.network, "preprod");
    assert.equal(deployment.networkId, 0);
    assert.equal(deployment.institutions.length, 3);

    assert.equal(
        deployment.evidence.policyId,
        "5be2ead44fa64bc5c51556d2f93da150aae84618421cb2533dbf7afa"
    );

    for (const config of deployment.institutions) {
        assert.equal(
            config.institution.registryPolicyId,
            config.registry.policyId
        );

        assert.equal(
            config.institution.registryAssetName,
            config.registry.registryAssetName
        );
    }
});

test("Deployment configuration is deterministic", () => {
    const first = createCardanoDeploymentConfig(
        createDeploymentInput()
    );

    const second = createCardanoDeploymentConfig(
        createDeploymentInput()
    );

    assert.deepEqual(first, second);
});

test("Deployment supports JSON round-trip", () => {
    const deployment = createCardanoDeploymentConfig(
        createDeploymentInput()
    );

    const restored = JSON.parse(
        JSON.stringify(deployment)
    );

    assert.deepEqual(restored, deployment);
});

test("Reject duplicate institution IDs", () => {
    const input = createDeploymentInput();

    input.institutions[1].id = " POLICE-A ";

    assert.throws(
        () => createCardanoDeploymentConfig(input),
        /Duplicate institution ID/
    );
});

test("Reject empty institution IDs", () => {
    const input = createDeploymentInput();

    input.institutions[0].id = " ";

    assert.throws(
        () => createCardanoDeploymentConfig(input),
        /Institution ID cannot be empty/
    );
});

test("Reject invalid deployment network", () => {
    const input = createDeploymentInput();

    input.network = "invalid-network";

    assert.throws(
        () => createCardanoDeploymentConfig(input),
        /Invalid Cardano network/
    );
});