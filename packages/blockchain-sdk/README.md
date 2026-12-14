# EviTrace Blockchain SDK

`@evitrace/blockchain-sdk` is the shared blockchain integration library for EviTrace, a decentralized legal evidence management infrastructure.

The SDK provides reusable interfaces for constructing, authorizing, signing, verifying, and submitting Cardano transactions associated with institutional authorization and evidence chain-of-custody management.

## Current Implementation Status

The core Cardano implementation has been completed and verified on the Cardano Preprod testnet. Midnight integration is a separate development workstream.

## Core Features

- Institutional Supervisor Registry NFT initialization.
- Dynamic supervisor replacement.
- Deterministic Evidence NFT generation.
- Evidence registration and integrity commitments.
- Two-phase institutional custody transfers.
- Examiner assignment and examination report recording.
- Multi-party transaction authorization.
- Cryptographic transaction signature verification.
- Partial witness merging.
- Configurable Blockfrost and Scalus transaction evaluation.
- Treasury-aware transaction coin selection.
- Plutus datum and redeemer serialization.
- Deterministic smart contract parameterization.

## Technology Stack

| Component | Technology |
|---|---|
| Blockchain | Cardano |
| Development network | Preprod |
| Smart contract language | Aiken |
| Script version | Plutus V3 |
| Transaction library | Mesh SDK 1.9.1 |
| Blockchain provider | Blockfrost |
| Local script evaluator | Scalus |
| SDK language | TypeScript |
| Runtime | Node.js |
| Module system | ECMAScript Modules |

## Installation and Build

Execute the following commands from the EviTrace repository root.

```bash
npm ci
npm run build -w @evitrace/blockchain-sdk
```

The SDK build automatically generates the contract definitions from the compiled Aiken blueprint before compiling the TypeScript source code.

## Basic Usage

```typescript
import {
    createCardanoProvider,
    createTransactionBuilder,
} from "@evitrace/blockchain-sdk";

const projectId = process.env.BLOCKFROST_PROJECT_ID;

if (!projectId) {
    throw new Error("Missing Blockfrost project ID");
}

const provider = createCardanoProvider(projectId);

const builder = createTransactionBuilder(
    projectId,
    { evaluator: "blockfrost" }
);
```

Create a fresh transaction builder for each transaction.

The Blockfrost project ID must belong to the Cardano Preprod network and must remain within the application backend.

## Transaction Authorization

EviTrace separates operational authorization from transaction funding.

| Operation | Required Signers |
|---|---|
| Initialize Supervisor Registry | Administrator, Treasury |
| Replace Supervisor | Administrator, Treasury |
| Register Evidence | Police Officer, Current Supervisor, Treasury |
| Initiate Custody Transfer | Current Institution Officer, Current Supervisor, Treasury |
| Accept Custody Transfer | Recipient Institution Officer, Current Supervisor, Treasury |
| Assign Examiner | GAD Officer, Current Supervisor, Treasury |
| Record Examination Report | Assigned Examiner, Current Supervisor, Treasury |

The SDK constructs unsigned transactions and verifies the required signatures. Wallet connection, user approval, private key management, and institutional Treasury signing are handled by the integrating applications.

## Testing Results

The Cardano implementation has achieved the following verified results:

| Testing Category | Result |
|---|---|
| Aiken unit tests | 181/181 passed |
| SDK regression tests | 179/179 passed |
| Positive Preprod workflow transactions | 8/8 verified |
| Final integration checks | 3/3 passed |

The complete evidence lifecycle was verified from registration through examination report recording.

[View final Evidence transaction on Cardanoscan](https://preprod.cardanoscan.io/transaction/b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d1)

## Documentation

- [Architecture](docs/architecture.md)
- [Getting Started](docs/getting-started.md)
- [Deployment Guide](docs/deployment-guide.md)
- [API Reference](docs/api-reference.md)
- [Transaction Workflows](docs/transaction-workflows.md)
- [Wallet Integration](docs/wallet-integration.md)
- [Backend Integration](docs/backend-integration.md)
- [Testing Results](docs/testing-results.md)
- [Troubleshooting](docs/troubleshooting.md)

## Running SDK Tests

```bash
npm test -w @evitrace/blockchain-sdk
```

## Oversight and Blockchain Auditing

The SDK includes a read-only Cardano Audit Client for
independent evidence monitoring and chain-of-custody
verification.

```typescript
import {
    createCardanoAuditClient,
} from "@evitrace/blockchain-sdk";

const auditor = createCardanoAuditClient({
    projectId: process.env.BLOCKFROST_PROJECT_ID!,
    deployment: deploymentConfig,
});

const audit = await auditor.auditEvidence(assetUnit);
```

Supported features:

- Current evidence state and custodian retrieval
- Pending transfer monitoring
- Institutional supervisor registry queries
- Transaction confirmation monitoring
- Historical evidence and custody reconstruction
- Evidence, event, and report commitment verification
- Consolidated on-chain consistency auditing

Validation:

- 221 Cardano SDK unit tests passed across test runs
- 13/13 live Oversight validation checks passed
- Consolidated live audit result: VERIFIED

See [Oversight Integration](docs/oversight-integration.md)
for the complete developer integration guide.

## Security and Integration Requirements

- Never expose Treasury private keys or Blockfrost credentials to frontend applications.
- Never commit wallet mnemonics or API credentials.
- Verify current Registry and Evidence UTxOs before constructing transactions.
- Reserve transaction inputs to prevent concurrent or stale UTxO reuse.
- Collect all required signatures over the same immutable transaction body.
- Verify the confirmed on-chain state before updating the corresponding application state.
- Keep confidential evidence files and sensitive case information off-chain.

## Current Limitations

- The SDK has been verified on Cardano Preprod, not Cardano Mainnet.
- End-to-end signing was verified using temporary MeshWallet identities. Actual 1AM wallet integration requires additional verification.
- Persistent UTxO reservation and transaction reconciliation must be implemented by application backends.
- Scalus network-specific cost model compatibility requires further verification.
- Cardano transactions are publicly observable. Off-chain access restrictions do not provide on-chain transaction confidentiality.
- The current deployment fixes the trusted institution configuration during contract parameterization.
- Test deployment identities must not be reused as production institutional identities.
- Native atomic coordination between Cardano and Midnight is not implemented.

## Project

EviTrace — UniHack Sri Lanka 2026.