import test from "node:test";
import assert from "node:assert/strict";

import {
    mkdtemp,
    writeFile,
    rm
} from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    InstitutionKind,
    createCardanoDeploymentConfig
} from "@evitrace/blockchain-sdk";

import {
    validateGadDeployment,
    loadGadDeployment
} from "./blockchain/deployment.mjs";

function fixture() {
    const definitions = [
        ["police-a", InstitutionKind.Police],
        ["police-b", InstitutionKind.Police],
        ["gad", InstitutionKind.GovernmentAnalyst]
    ];

    return createCardanoDeploymentConfig({
        network: "preprod",

        institutions: definitions.map(
            ([id, kind], i) => ({
                id,
                kind,
                administrator:
                    (i + 1).toString(16).padStart(2, "0").repeat(28),

                treasury:
                    (i + 11).toString(16).padStart(2, "0").repeat(28),

                seed: {
                    transactionId:
                        (i + 21).toString(16).padStart(2, "0").repeat(32),
                    outputIndex: 0
                }
            })
        )
    });
}

test("accept consistent shared deployment", () => {
    const deployment = fixture();

    assert.deepEqual(
        validateGadDeployment(deployment),
        deployment
    );
});

test("reject non-Preprod deployment", () => {
    const deployment = fixture();

    deployment.network = "mainnet";

    assert.throws(
        () => validateGadDeployment(deployment),
        /Preprod/
    );
});

test("reject missing Police B institution", () => {
    const deployment = fixture();

    deployment.institutions =
        deployment.institutions.filter(
            item => item.id !== "police-b"
        );

    assert.throws(
        () => validateGadDeployment(deployment),
        /police-b/
    );
});

test("reject incorrect GAD institution kind", () => {
    const deployment = fixture();

    deployment.institutions.find(
        item => item.id === "gad"
    ).institution.kind = InstitutionKind.Police;

    assert.throws(
        () => validateGadDeployment(deployment),
        /Invalid institution kind/
    );
});

test("reject modified Evidence policy ID", () => {
    const deployment = fixture();

    deployment.evidence.policyId = "ff".repeat(28);

    assert.throws(
        () => validateGadDeployment(deployment),
        /integrity mismatch/
    );
});

test("reject modified Registry address", () => {
    const deployment = fixture();

    deployment.institutions.find(
        item => item.id === "gad"
    ).registry.address = "invalid-address";

    assert.throws(
        () => validateGadDeployment(deployment),
        /integrity mismatch/
    );
});

test("load and validate deployment JSON", async () => {
    const directory = await mkdtemp(
        join(tmpdir(), "gad-deployment-")
    );

    try {
        const path = join(directory, "deployment.json");
        const deployment = fixture();

        await writeFile(
            path,
            JSON.stringify(deployment),
            "utf8"
        );

        assert.deepEqual(
            await loadGadDeployment(path),
            deployment
        );
    } finally {
        await rm(directory, {
            recursive: true,
            force: true
        });
    }
});
