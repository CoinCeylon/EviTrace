import {
    readFileSync,
    writeFileSync,
    mkdirSync,
    writeFile,
} from "node:fs";

import { fileURLToPath } from "node:url";
import path from "node:path";

// Resolve project paths
const scriptDirectory = path.dirname(
    fileURLToPath(import.meta.url)
);

const blueprintPath = path.resolve(
    scriptDirectory,
    "../../../blockchain/cardano/plutus.json"
);

const outputPath = path.resolve(
    scriptDirectory,
    "../src/cardano/generated/contracts.generated.ts"
);

// Read and validate the Aiken blueprint

const blueprint = JSON.parse(
    readFileSync(blueprintPath, "utf8")
);

if (blueprint.preamble?.plutusVersion !== "v3") {
    throw new Error(
        "Expected a Plutus V3 blueprint"
    );
}

if (!Array.isArray(blueprint.validators)) {
    throw new Error(
        "Blueprint does not contain validator"
    );
}

// Extract and validate a multi-purpose validator
function extractContract(prefix, expectedParameters) {
    const purposes = ["mint", "spend", 'else'];

    const validators = purposes.map((purpose) => {
        const title = `${prefix}.${purpose}`;

        const matches = blueprint.validators.filter(
            (validator) => validator.title === title 
        );

        if (matches.length !== 1) {
            throw new Error(
                `Expected exactly one validator: ${title}`
            );
        }

        return matches[0];
    });

    const reference = validators[0];

    if (
        typeof reference.compiledCode !== "string" ||
        !/^(?:[0-9a-fA-F]{2})+$/.test(
            reference.compiledCode
        )
    ) {
        throw new Error(`Invalid compiled code: ${prefix}`);
    }

    if (
        typeof reference.hash !== "string" ||
        !/^[0-9a-fA-F]{56}$/.test(reference.hash)
    ) {
        throw new Error(
            `Invalid script hash: ${prefix}`
        );
    }

    for (const validator of validators) {
        if (
            validator.compiledCode !== reference.compiledCode ||
            validator.hash !== reference.hash
        ) {
            throw new Error(
                `Validator handlers do not match: ${prefix}`
            );
        }

        const parameters = (
            validator.parameters ?? []
        ).map((parameter) => parameter.title);

        if (
            JSON.stringify(parameters) !==
            JSON.stringify(expectedParameters)
        ) {
            throw new Error(
                `Unexpected parameter structure: ${validator.title}`
            );
        }
    }

    return {
        title: reference.title,
        compiledCode: reference.compiledCode.toLowerCase(),
        hash: reference.hash.toLowerCase(),
        parameters: expectedParameters,
        version: "V3",
    };
}

// Extract EviTrace contracts
const supervisorRegistry = extractContract(
    "supervisor_registry.supervisor_registry",
    ["administrator", "treasury", "seed"]
);

const evidence = extractContract(
    "evidence.evidence",
    ["institutions"]
);

// Generate the TypeScript module
const generatedContent = [
    "// AUTO-GENERATED FILE. DO NOT EDIT MANUALLY",
    "// Source: blockchain/cardano/plutus.json",
    "// Generator: scripts/generated-contracts.mjs",
    "",
    `export const SUPERVISOR_REGISTRY_CONTRACT = ${JSON.stringify(
        supervisorRegistry,
        null,
        4
    )} as const;`,
    "",
    `export const EVIDENCE_CONTRACT = ${JSON.stringify(
        evidence,
        null,
        4
    )} as const;`,
    "",
].join("\n");

mkdirSync(path.dirname(outputPath), {
    recursive: true,
});

writeFileSync(
    outputPath,
    generatedContent,
    "utf8"
);

// Generate summary
console.log("Contract module generated successfully.");

for (const contract of [supervisorRegistry, evidence]) {
    console.log("\nContract:", contract.title);
    console.log("Version:", contract.version);
    console.log("Hash:", contract.hash);
    console.log(
        "Compiled bytes:",
        contract.compiledCode.length / 2
    );
    console.log(
        "Parameters:",
        contract.parameters.join(", ")
    );
}