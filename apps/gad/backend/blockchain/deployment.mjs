import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

import {
    InstitutionKind,
    createCardanoDeploymentConfig
} from "@evitrace/blockchain-sdk";

export function validateGadDeployment(deployment) {
    if (
        !deployment ||
        deployment.network !== "preprod" ||
        deployment.networkId !== 0
    ) {
        throw new Error("Cardano Preprod deployment required");
    }

    if (!Array.isArray(deployment.institutions)) {
        throw new Error("Invalid institution configuration");
    }

    const required = new Map([
        ["police-a", InstitutionKind.Police],
        ["police-b", InstitutionKind.Police],
        ["gad", InstitutionKind.GovernmentAnalyst]
    ]);

    for (const [id, kind] of required) {
        const matches = deployment.institutions.filter(
            item => item.id === id
        );

        if (matches.length !== 1) {
            throw new Error(
                `Expected exactly one institution: ${id}`
            );
        }

        if (matches[0].institution?.kind !== kind) {
            throw new Error(
                `Invalid institution kind: ${id}`
            );
        }
    }

    const reconstructed = createCardanoDeploymentConfig({
        network: "preprod",

        institutions: deployment.institutions.map(
            item => ({
                id: item.id,
                kind: item.institution.kind,
                administrator: item.administrator,
                treasury: item.institution.treasury,
                seed: item.seed
            })
        )
    });

    if (!isDeepStrictEqual(deployment, reconstructed)) {
        throw new Error(
            "Deployment configuration integrity mismatch"
        );
    }

    return reconstructed;
}

export async function loadGadDeployment(filePath) {
    if (typeof filePath !== "string" || !filePath.trim()) {
        throw new Error("Missing deployment file path");
    }

    const content = await readFile(filePath, "utf8");

    return validateGadDeployment(
        JSON.parse(content)
    );
}
