# Getting Started with the EviTrace Blockchain SDK

## 1. Introduction

This guide explains how to configure and use `@evitrace/blockchain-sdk` within an EviTrace application backend.

The SDK provides the shared Cardano integration layer for institutional authorization, evidence registration, custody transfers, examiner assignment, and examination report recording.

## 2. Prerequisites

Before integrating the SDK, ensure that the following requirements are satisfied:

- Access to the EviTrace GitHub repository.
- Node.js 22 or a compatible runtime.
- npm with workspace support.
- Access to a Cardano Preprod blockchain provider.
- A valid Blockfrost Preprod project ID.
- Institutional Cardano wallet identities.
- A funded institutional Treasury wallet.
- Access to the shared Cardano deployment configuration.

Aiken is required when modifying or recompiling Smart Contracts. It is not required for ordinary SDK usage when the compiled blueprint is already available.

## 3. Update the Repository

Retrieve the latest shared implementation.

```bash
git switch main
git pull --ff-only origin main
```

Developers with ongoing application changes should merge or rebase their development branch appropriately instead of overwriting local work.

## 4. Install Dependencies

Execute the following command from the repository root:

```bash
npm ci
```

The Blockchain SDK is managed as an internal npm workspace package.

Add the following dependency to the integrating backend's `package.json` dependencies:

```json
"@evitrace/blockchain-sdk": "1.0.0"
```

Run `npm install` from the repository root after modifying workspace dependencies.

The SDK is not currently distributed as a public npm package.

## 5. Build the Blockchain SDK

```bash
npm run build -w @evitrace/blockchain-sdk
```

The build process:

1. Reads the compiled Aiken blueprint.
2. Validates the contract definitions.
3. Generates the TypeScript contract module.
4. Compiles the SDK into the `dist` directory.

Applications should import functions from the public SDK package rather than directly importing internal source files.

## 6. Configure Environment Variables

Add the following variable to the application backend's environment configuration:

```env
BLOCKFROST_PROJECT_ID=your_preprod_project_id
```

The value must correspond to a valid Cardano Preprod project.

Never expose this credential through frontend environment variables or commit it to version control.

For hosted applications, configure the credential using the hosting provider's environment variable management interface.

The SDK does not require institutional private keys or wallet mnemonics as configuration parameters.

## 7. Initialize the Blockchain Provider

```typescript
import {
    createCardanoProvider,
} from "@evitrace/blockchain-sdk";

const projectId = process.env.BLOCKFROST_PROJECT_ID;

if (!projectId) {
    throw new Error("Missing Blockfrost project ID");
}

const provider = createCardanoProvider(projectId);
```

The provider is used to retrieve blockchain information, resolve UTxOs, evaluate transactions where applicable, and submit signed transactions.

## 8. Create a Transaction Builder

```typescript
import {
    createTransactionBuilder,
} from "@evitrace/blockchain-sdk";

const builder = createTransactionBuilder(
    projectId,
    {
        evaluator: "blockfrost",
    }
);
```

The SDK supports two transaction evaluation strategies:

| Evaluator | Description |
|---|---|
| blockfrost | Remote script evaluation through Blockfrost |
| scalus | Local Plutus script evaluation |

Blockfrost is the default evaluator.

Scalus can be selected explicitly:

```typescript
const builder = createTransactionBuilder(
    projectId,
    {
        evaluator: "scalus",
    }
);
```

Both strategies have passed transaction construction and evaluation checks using actual Preprod state.

The complete positive on-chain workflow was tested using Scalus.

Scalus network-specific cost model compatibility remains an outstanding verification requirement.

Always create a fresh transaction builder for each transaction. Do not reuse a builder that has already constructed another transaction.

## 9. Retrieve Wallet UTxOs

```typescript
const treasuryAddress = "addr_test1...";

const utxos = await provider.fetchAddressUTxOs(
    treasuryAddress
);

console.log(utxos);
```

Replace the example address with the institutional Treasury address.

The integrating backend must distinguish ordinary funding inputs, reserved seed UTxOs, and collateral.

## 10. Prepare Transaction Funding

The SDK accepts a transaction funding configuration with the following structure:

```typescript
import type {
    TransactionFunding,
} from "@evitrace/blockchain-sdk";

const funding: TransactionFunding = {
    treasury: treasuryPaymentKeyHash,
    changeAddress: treasuryAddress,
    fundingUtxos: availableFundingUtxos,
    collateral: collateralUtxo,
};
```

The variables in this example must be supplied by the application backend.

Funding requirements:

- Regular funding inputs must belong to the authorized institutional Treasury.
- Collateral must be a separate ADA-only UTxO.
- Collateral must not appear among ordinary funding inputs.
- Funding inputs must not contain duplicate output references.
- The change address must belong to the authorized Treasury.
- Reserved or already-spent UTxOs must not be selected.

The SDK validates funding structure and ownership information. The backend remains responsible for verifying actual UTxO availability and managing concurrent reservations.

## 11. Load the Shared Deployment Configuration

Every participating application must use the same agreed Cardano deployment configuration.

This configuration identifies:

- The participating institutions.
- Institutional Administrator and Treasury identities.
- Registry seed references.
- Registry NFT identities.
- Registry contract addresses.
- The shared Evidence policy ID and contract address.

Do not independently generate a different Evidence deployment configuration for each application.

Refer to the Deployment Guide before initializing institutional Registries.

## 12. Retrieve a Current Registry State

```typescript
const institution = deployment.institutions.find(
    item => item.id === "police-a"
);

if (!institution) {
    throw new Error("Institution not configured");
}

const registry = institution.registry;

const utxos = await provider.fetchAddressUTxOs(
    registry.address,
    registry.registryAssetUnit
);

const matches = utxos.filter(utxo =>
    utxo.output.address === registry.address &&
    utxo.output.amount.some(asset =>
        asset.unit === registry.registryAssetUnit &&
        asset.quantity === "1"
    )
);

if (matches.length !== 1) {
    throw new Error("Expected a unique Registry state");
}

const registryUtxo = matches[0];
```

After a recently confirmed transaction, the provider may temporarily return outdated or incomplete UTxO information.

Production integrations should implement bounded retries and verify the expected transaction reference when retrieving newly created states.

## 13. Decode the Registry Datum

```typescript
import {
    deserializeSupervisorRegistryDatum,
} from "@evitrace/blockchain-sdk";

if (!registryUtxo.output.plutusData) {
    throw new Error("Registry inline datum missing");
}

const datum = deserializeSupervisorRegistryDatum(
    registryUtxo.output.plutusData
);

console.log("Current supervisor:", datum.supervisor);
console.log("Registry version:", datum.version.toString());
```

The current supervisor must be obtained from the genuine Registry state rather than relying exclusively on a cached application role assignment.

## 14. Standard Transaction Integration Workflow

Every supported blockchain operation follows this general process:

1. Authenticate the application user.
2. Verify institutional permissions.
3. Retrieve the relevant Registry and Evidence state.
4. Select and reserve available Treasury funding and collateral.
5. Create a fresh transaction builder.
6. Construct the unsigned transaction using the appropriate SDK function.
7. Store the original transaction CBOR and transaction body hash.
8. Collect the required wallet signatures.
9. Merge and cryptographically verify the partial witness sets.
10. Submit the completed transaction.
11. Wait for blockchain confirmation.
12. Retrieve and verify the resulting on-chain state.
13. Reconcile the application database and reserved UTxOs.

The transaction body must remain unchanged throughout the signing process.

## 15. Important TypeScript Considerations

Blockchain quantities and state versions may use JavaScript `bigint`.

For example:

```typescript
const lockedLovelace = 3000000n;
```

One ADA equals 1,000,000 lovelace.

JavaScript does not directly support serializing bigint values through ordinary `JSON.stringify()`.

Convert bigint values into decimal strings at HTTP or database serialization boundaries, and restore them explicitly when required.

Do not convert large blockchain quantities into JavaScript numbers without checking precision.

## 16. Verify the SDK Installation

Run the SDK regression suite:

```bash
npm test -w @evitrace/blockchain-sdk
```

The verified implementation passed 179 SDK regression tests.

The repository also contains dedicated Preprod testing scripts. These scripts use temporary test identities and previously prepared test deployment references.

Do not execute transaction-submitting test scripts against institutional wallets.

## 17. Integration Responsibilities

The SDK does not manage application accounts, institutional wallet secrets, evidence files, user approval interfaces, or application databases.

Each application developer must implement:

- Wallet connection and user approval.
- Institutional authentication and authorization.
- Treasury funding and signing.
- Secure credential management.
- Transaction coordination and UTxO reservation.
- Evidence storage and commitment generation.
- Transaction confirmation and database reconciliation.
- Error recovery and operational monitoring.

Continue with the Deployment Guide and Transaction Workflows documentation before implementing blockchain-backed application operations.

## 18. Provider Availability

The current prototype uses Blockfrost for Cardano Preprod access.

The project team should prepare a provider migration strategy before the existing service becomes unavailable.

Provider availability and shutdown timelines must be confirmed using the provider's official communications. Switching evaluation to Scalus does not eliminate the need for blockchain data retrieval and transaction submission infrastructure.