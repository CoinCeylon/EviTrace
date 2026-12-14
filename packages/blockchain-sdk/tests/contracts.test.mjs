import test from "node:test";
import assert from "node:assert/strict";

import {
    InstitutionKind,
    parameterizeSupervisorRegistry,
    parameterizeEvidenceContract,
} from "../dist/index.js";

function createParameters() {
    return {
        administrator: "aa".repeat(28),
        treasury: "bb".repeat(28),
        seed: {
            transactionId: "ab".repeat(32),
            outputIndex: 0,
        },
    };
}

const EXPECTED_POLICY_ID =
    "ed3e03a2e9c7d13a10ce25b57247209e4f7ffe08c6051e4aa4b97acd";

const EXPECTED_ASSET_NAME =
    "25d43aad349bd095ecfccad664d3796580d0a4d7368a16755942107b739dac9c";

const EXPECTED_ADDRESS =
    "addr_test1wrknuqaza8razwssecjm2uj8yz0y7ll7prrq28j25juh4ngtwju6w";

test("Registry policy ID matches independent Aiken result", () => {
    const registry = parameterizeSupervisorRegistry(createParameters());

    assert.equal(registry.policyId, EXPECTED_POLICY_ID);
});

test("Registry generates the expected testnet address", () => {
    const registry = parameterizeSupervisorRegistry(createParameters());

    assert.equal(registry.address, EXPECTED_ADDRESS);
    assert.equal(registry.networkId, 0);
    assert.equal(registry.script.version, "V3");
});

test("Registry generates the expected NFT asset identity", () => {
    const registry = parameterizeSupervisorRegistry(createParameters());

    assert.equal(registry.registryAssetName, EXPECTED_ASSET_NAME);

    assert.equal(
        registry.registryAssetUnit,
        EXPECTED_POLICY_ID + EXPECTED_ASSET_NAME
    );

    assert.equal(registry.registryAssetUnit.length, 120);
});

test("Registry parameterization is deterministic", () => {
    const first = parameterizeSupervisorRegistry(createParameters());
    const second = parameterizeSupervisorRegistry(createParameters());

    assert.deepEqual(first, second);
});

test("Changing administrator changes the policy ID", () => {
    const parameters = createParameters();
    parameters.administrator = "cc".repeat(28);

    const registry = parameterizeSupervisorRegistry(parameters);

    assert.notEqual(registry.policyId, EXPECTED_POLICY_ID);
});

test("Changing treasury changes the policy ID", () => {
    const parameters = createParameters();
    parameters.treasury = "cc".repeat(28);

    const registry = parameterizeSupervisorRegistry(parameters);

    assert.notEqual(registry.policyId, EXPECTED_POLICY_ID);
});

test("Changing seed changes policy ID and asset name", () => {
    const parameters = createParameters();
    parameters.seed.outputIndex = 1;

    const registry = parameterizeSupervisorRegistry(parameters);

    assert.notEqual(registry.policyId, EXPECTED_POLICY_ID);
    assert.notEqual(registry.registryAssetName, EXPECTED_ASSET_NAME);
});

test("Network ID changes address but not policy ID", () => {
    const testnet = parameterizeSupervisorRegistry(createParameters(), 0);
    const mainnet = parameterizeSupervisorRegistry(createParameters(), 1);

    assert.equal(testnet.policyId, mainnet.policyId);
    assert.equal(testnet.script.code, mainnet.script.code);
    assert.equal(testnet.registryAssetUnit, mainnet.registryAssetUnit);

    assert.notEqual(testnet.address, mainnet.address);
    assert.ok(mainnet.address.startsWith("addr1"));
    assert.equal(mainnet.networkId, 1);
});

test("Invalid network ID is rejected", () => {
    assert.throws(
        () => parameterizeSupervisorRegistry(createParameters(), 2),
        /Invalid Cardano network ID/
    );
});

test("Invalid administrator hash is rejected", () => {
    const parameters = createParameters();
    parameters.administrator = "abcd";

    assert.throws(
        () => parameterizeSupervisorRegistry(parameters),
        /administrator.*28-byte hexadecimal string/i
    );
});

test("Identical administrator and treasury are rejected", () => {
    const parameters = createParameters();
    parameters.treasury = parameters.administrator;

    assert.throws(
        () => parameterizeSupervisorRegistry(parameters),
        /Administrator and treasury must be different/
    );
});

test("Invalid seed output index is rejected", () => {
    const parameters = createParameters();
    parameters.seed.outputIndex = -1;

    assert.throws(
        () => parameterizeSupervisorRegistry(parameters),
        /Output index must be a non-negative safe integer/
    );
});

// Evidence contract test fixtures
function createEvidenceParameters() {
    const configurations = [
        {
            kind: InstitutionKind.Police,
            administrator: "11".repeat(28),
            treasury: "21".repeat(28),
            transactionId: "31".repeat(32),
        },

        {
            kind: InstitutionKind.Police,
            administrator: "12".repeat(28),
            treasury: "22".repeat(28),
            transactionId: "32".repeat(32),
        },

        {
            kind: InstitutionKind.GovernmentAnalyst,
            administrator: "13".repeat(28),
            treasury: "23".repeat(28),
            transactionId: "33".repeat(32),
        },
    ];

    const institutions = configurations.map(config => {
        const registry = parameterizeSupervisorRegistry({
            administrator: config.administrator,
            treasury: config.treasury,
            seed: {
                transactionId: config.transactionId,
                outputIndex: 0,
            },
        });

        return {
            kind: config.kind,
            treasury: config.treasury,
            registryPolicyId: registry.policyId,
            registryAssetName: registry.registryAssetName,
        };
    });

    return {institutions};
}

const EXPECTED_EVIDENCE_POLICY_ID = "5be2ead44fa64bc5c51556d2f93da150aae84618421cb2533dbf7afa";

const EXPECTED_EVIDENCE_ADDRESS = "addr_test1wpd796k5f7nyh3w9z4td97fa59g246zxrpppevjn8klh47sv6nlxc";

// Evidence contract parameterization tests
test ("Evidence policy ID matches independent Aiken result", () => {
    const evidence = parameterizeEvidenceContract(
        createEvidenceParameters()
    );

    assert.equal(
        evidence.policyId,
        EXPECTED_EVIDENCE_POLICY_ID
    );
});

test("Evidence generated the expected testnet address", () => {
    const evidence = parameterizeEvidenceContract(
        createEvidenceParameters()
    );

    assert.equal(evidence.address, EXPECTED_EVIDENCE_ADDRESS);
    assert.equal(evidence.networkId,0);
    assert.equal(evidence.script.version, "V3");
});

test("Evidence parameterization is deterministic", () => {
    const parameters = createEvidenceParameters();

    const first = parameterizeEvidenceContract(parameters);
    const second = parameterizeEvidenceContract(parameters);

    assert.deepEqual(first,second);
});

test("Changing institution treasury changes Evidence policy ID", () => {
    const parameters = createEvidenceParameters();

    parameters.institutions[0].treasury = "ff".repeat(28);

    const evidence = parameterizeEvidenceContract(parameters);

    assert.notEqual(
        evidence.policyId,
        EXPECTED_EVIDENCE_POLICY_ID
    );
});

test("Changing institution order changes Evidence policy ID", () => {
    const parameters = createEvidenceParameters();

    parameters.institutions.reverse();

    const evidence = parameterizeEvidenceContract(parameters);

    assert.notEqual(
        evidence.policyId,
        EXPECTED_EVIDENCE_POLICY_ID
    );
});

test("Evidence network ID changes address but not policy ID", () => {
    const parameters = createEvidenceParameters();

    const testnet = parameterizeEvidenceContract(parameters, 0);
    const mainnet = parameterizeEvidenceContract(parameters, 1);

    assert.equal(testnet.policyId, mainnet.policyId);
    assert.equal(testnet.script.code, mainnet.script.code);
    assert.notEqual(testnet.address, mainnet.address);
    assert.ok(mainnet.address.startsWith("addr1"));
});

test("Evidence rejects an empty institution list", () => {
    assert.throws(
        () => parameterizeEvidenceContract({ institutions: [] }),
        /At least one institution is required/
    );
});

test("Evidence rejects duplicate institution treasuries", () => {
    const parameters = createEvidenceParameters();

    parameters.institutions[1].treasury =
        parameters.institutions[0].treasury;

    assert.throws(
        () => parameterizeEvidenceContract(parameters),
        /Duplicate institution treasury/
    );
});

test("Evidence rejects duplicate Registry Policy IDs", () => {
    const parameters = createEvidenceParameters();

    parameters.institutions[1].registryPolicyId =
        parameters.institutions[0].registryPolicyId;

    assert.throws(
        () => parameterizeEvidenceContract(parameters),
        /Duplicate registry policy ID/
    );
});

test("Evidence rejects invalid institution kind", () => {
    const parameters = createEvidenceParameters();

    parameters.institutions[0].kind = 99;

    assert.throws(
        () => parameterizeEvidenceContract(parameters),
        /Invalid institution kind/
    );
});

test("Evidence rejects invalid network ID", () => {
    assert.throws(
        () => parameterizeEvidenceContract(
            createEvidenceParameters(),
            2
        ),
        /Invalid Cardano network ID/
    );
});
