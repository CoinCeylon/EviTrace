# EviTrace Blockchain SDK — Troubleshooting Guide

## 1. Introduction

This guide describes common integration problems and issues encountered during actual Cardano Preprod testing.

Always identify the stage at which a failure occurs before modifying Smart Contracts or rebuilding transactions.

## 2. Identify the Failure Stage

| Stage | Typical failure |
|---|---|
| Environment setup | Missing dependencies or credentials |
| Deployment configuration | Incorrect institution identities or seed references |
| State retrieval | Missing or stale Registry or Evidence UTxOs |
| Funding preparation | Insufficient funds or invalid collateral |
| Transaction construction | Invalid parameters or state conditions |
| Script evaluation | Plutus validation failure |
| Wallet signing | Rejected approval or incompatible witness |
| Witness merging | Invalid or incomplete signatures |
| Transaction submission | Ledger rejection or provider error |
| Confirmation | Delayed indexing or uncertain transaction outcome |
| State verification | Unexpected resulting datum or NFT state |

Do not weaken Smart Contract security conditions merely to make a transaction pass.

## 3. SDK Package Cannot Be Found

### Example error

```text
Cannot find module '@evitrace/blockchain-sdk'
```

### Possible causes

- Workspace dependencies are not installed.
- The SDK has not been built.
- The application backend does not declare the SDK dependency.
- Deployment excludes the required workspace package.

### Resolution

Execute from the repository root:

```bash
npm ci
npm run build -w @evitrace/blockchain-sdk
```

Verify that the integrating backend declares the shared SDK as a workspace dependency.

Do not assume the package is available on the public npm registry.

## 4. Test Script Cannot Be Found

### Example error

```text
MODULE_NOT_FOUND
```

### Resolution

Check the file path, file extension, and working directory.

```bash
ls -la packages/blockchain-sdk/scripts/
```

Verify that the intended script exists and has been saved.

Run repository-relative test commands from the repository root.

This error occurs before the missing script can execute and does not itself indicate a blockchain transaction failure.

## 5. Invalid Blockfrost Project ID

### Possible causes

- Missing environment variable.
- Incorrect provider credentials.
- Preview or Mainnet credentials supplied instead of Preprod credentials.
- Expired or revoked project access.

### Resolution

Ensure the backend environment contains:

```env
BLOCKFROST_PROJECT_ID=your_preprod_project_id
```

Verify the credential through the provider's supported management interface.

Never print the full credential in debugging logs or share it with browser clients.

## 6. Insufficient Treasury Funds

### Symptoms

- Input selection failure.
- Insufficient balance.
- Failure to satisfy minimum output ADA.
- Insufficient funds for transaction fees.

### Resolution

Inspect available Treasury UTxOs.

```typescript
const utxos = await provider.fetchAddressUTxOs(
    treasuryAddress
);
```

Verify:

- Total available lovelace.
- Reserved funding inputs.
- Separate collateral.
- Required seed UTxOs.
- Minimum ADA requirements.
- Estimated transaction fees.

A wallet's total ADA balance does not guarantee that an appropriate set of unreserved transaction inputs is available.

## 7. Faucet Limit Exceeded

Cardano testnet faucets may enforce request limits.

If another authorized Preprod test wallet has sufficient test ADA, a normal wallet-to-wallet transfer may be used to fund the required Treasury.

The reference testing environment used a Police Treasury transfer to fund the GAD Treasury.

Never use Mainnet ADA as a substitute for Preprod test ADA.

Only transfer funds from wallets that the application or authorized operator controls.

## 8. Missing Separate Collateral UTxO

### Example error

```text
Treasury requires a separate ADA collateral UTxO
```

### Possible causes

- Treasury has only one UTxO.
- The collateral contains native tokens.
- Collateral has already been consumed or reserved.
- The collateral selection predicate is incorrect.
- Collateral is also included among regular funding inputs.

### Resolution

Prepare a separate ADA-only Treasury UTxO.

For the reference test environment, 10 tADA was used as a dedicated collateral allocation.

This amount is a testing convention rather than a universal Cardano protocol requirement.

Inspect the actual UTxO amount structure:

```typescript
console.dir(utxos, { depth: null });
```

Mesh UTxO asset quantities are commonly represented as decimal strings.

Ensure quantity comparisons use compatible types.

## 9. Script Evaluation Failure

### Example error

```text
Evaluate redeemers failed: Tx evaluation failed
```

### Possible causes

- Incorrect Registry or Evidence state.
- Missing required signer hashes in the transaction body.
- Invalid contract parameters.
- Incorrect redeemer or datum serialization.
- Invalid transaction inputs or outputs.
- Unauthorized Treasury change recipient.
- Provider evaluation failure.

### Resolution

First verify the transaction input parameters and expected state.

Use the supported evaluator configuration to obtain additional diagnostic information.

```typescript
const builder = createTransactionBuilder(
    projectId,
    { evaluator: "scalus" }
);
```

Scalus evaluates Plutus scripts locally using resolved transaction inputs.

Local evaluation does not independently guarantee that those inputs remain unspent on the live ledger.

Do not disable script evaluation as a workaround.

## 10. Mesh Coin Selection and Treasury Change Addresses

### Observed failure

During Preprod testing, the Registry validator rejected an intermediate transaction because an automatically generated change output did not belong to the authorized Treasury.

The failure occurred during minimum fee calculation.

### Cause

The Mesh SDK's coin selection process temporarily used an intermediate change address before final change address resolution.

EviTrace Smart Contracts enforce strict Treasury-only funding and change output rules.

### Resolution

Use the shared SDK transaction builder factory:

```typescript
const builder = createTransactionBuilder(projectId);
```

The SDK includes a Treasury-aware coin selector that normalizes intermediate change addresses before evaluation and transaction size estimation.

Do not instantiate an unmodified Mesh transaction builder for EviTrace operations unless equivalent behavior has been independently verified.

Do not edit files directly inside node_modules.

Do not remove the Treasury output validation conditions from the Smart Contracts.

## 11. Debugging Aiken Validator Failures

When normal evaluation errors do not identify the failed condition, a separate trace-enabled Aiken blueprint may be generated for diagnostic purposes.

From the Cardano project directory:

```bash
aiken build --trace-level verbose --trace-filter all --out plutus.debug.json
```

Important restrictions:

- Preserve the original production blueprint.
- Treat the debug blueprint as temporary.
- Prevent signing and transaction submission while using debug contracts.
- Do not deploy trace-enabled contracts accidentally.
- Restore the original SDK blueprint configuration afterward.
- Rebuild the SDK using the original compiled contracts.

Debug tracing changes compiled script bytes and may change contract hashes, policy IDs, and addresses.

A successful evaluation using a debug contract must be followed by verification using the original contract.

## 12. Debug Blueprint Is Not Loaded

### Symptoms

- Parameterized policy ID remains unchanged.
- Execution budget remains unchanged.
- Expected debugging traces are missing.

### Resolution

Verify the actual blueprint path used by the SDK contract generator.

```bash
grep -nE 'plutus|blueprint' packages/blockchain-sdk/scripts/generate-contracts.mjs
```

Changing a source comment does not change the blueprint file being loaded.

Verify the generated contract hashes and rebuild output.

The original production blueprint path must be restored after debugging.

## 13. Missing Registry or Evidence State

### Example error

```text
Expected one state UTxO, found 0
```

### Possible causes

- Incorrect contract address.
- Incorrect NFT asset unit.
- Deployment configuration mismatch.
- Transaction has not been confirmed.
- Provider indexing delay.
- Expected state was not created.
- State has already been consumed by another operation.

### Resolution

Retrieve the transaction information and outputs:

```typescript
const txInfo = await provider.fetchTxInfo(
    transactionId
);

const outputs = await provider.fetchUTxOs(
    transactionId
);
```

Then retrieve the current state:

```typescript
const utxos = await provider.fetchAddressUTxOs(
    contractAddress,
    assetUnit
);
```

Verify the expected script address, NFT quantity, and inline datum.

Historical outputs returned by transaction ID may already have been spent.

Do not assume a historical output is a current state UTxO.

## 14. Delayed State Indexing After Confirmation

### Observed behavior

A transaction was confirmed, but the newly created state UTxO was temporarily absent from address queries.

### Resolution

Implement bounded state retrieval retries.

For example, the reference testing environment used:

- Retry interval: five seconds.
- Default state retrieval timeout: 120 seconds.

After a state transition, verify that the returned state belongs to the expected transaction ID.

These values are testing defaults and may be adjusted to suit application requirements.

Do not immediately submit another transaction because the new state is temporarily unavailable.

## 15. Unexpected Old State After an Update

A provider may temporarily return a previously indexed Registry or Evidence state after a newer transaction has been confirmed.

### Resolution

Compare:

- Expected transaction ID.
- Output index.
- Expected datum version.
- Expected NFT identity.

Continue querying within a bounded retry period until the expected state is available.

If the expected state cannot be retrieved, enter a reconciliation process.

Do not automatically build the next operation against the stale state.

## 16. Already-Spent Transaction Inputs

### Example ledger errors

```text
BadInputsUTxO
ValueNotConservedUTxO
TranslationLogicMissingInput
```

### Observed cause

The Preprod lifecycle test attempted to reuse an Evidence seed that had already been consumed during successful Evidence registration.

A stale provider response was the likely cause.

### Resolution

- Identify the missing transaction input reference.
- Verify whether it has already been consumed.
- Exclude consumed inputs from future funding selection.
- Refresh the current Treasury UTxO set.
- Rebuild the transaction using valid inputs.
- Collect new signatures for the reconstructed transaction.

The reference testing scripts use in-memory consumed-input tracking.

Production-oriented backends must persist UTxO reservations and transaction reconciliation records across process restarts.

## 17. Registry Seed or Evidence Seed Missing

### Possible causes

- The designated seed was consumed by a previous successful transaction.
- The seed was accidentally selected for another operation.
- Incorrect historical seed reference.
- Stale or incorrect wallet configuration.

### Resolution

For Registry initialization, first verify whether the Registry NFT already exists.

Do not generate a different Registry seed merely because the original seed has been consumed.

The original Registry seed reference remains part of the immutable Registry contract configuration.

For Evidence registration, verify whether the intended Evidence NFT already exists before selecting another seed.

Reserve seed UTxOs exclusively for their intended initialization operations.

## 18. Contract Policy ID or Address Mismatch

### Possible causes

- Different institutional Administrator identities.
- Different Treasury identities.
- Different Registry seed references.
- Different trusted institution ordering.
- Different compiled Smart Contract versions.
- Accidental use of a debug blueprint.
- Incorrect network configuration.

### Resolution

Compare the shared deployment configuration across all applications.

Verify the original compiled contract hashes.

Ensure all applications use the same ordered trusted institution list.

Existing Registry and Evidence NFTs cannot be moved into newly parameterized contracts merely by changing application configuration.

## 19. Missing Required Signatures

### Example error

```text
Transaction signatures are incomplete
```

### Resolution

Inspect the signature status:

```typescript
const status = await verifyRequiredSignatures(
    transactionCbor
);

console.log(status.requiredSigners);
console.log(status.signedBy);
console.log(status.missingSigners);
```

Request signatures only from the outstanding required signers.

Verify that every wallet is signing the same original transaction body.

A signature from an unauthorized wallet cannot replace a required institutional signature.

## 20. Invalid Partial Witness

### Possible causes

- Wallet returned a complete transaction instead of a witness set.
- Incorrect CBOR representation.
- Signature belongs to a different transaction body.
- Wallet does not support the required partial signing operation.
- Witness contains an invalid verification-key signature.

### Resolution

Verify the wallet's partial signing interface.

A CIP-30-compatible signing request generally uses:

```typescript
const witness = await walletApi.signTx(
    unsignedTx,
    true
);
```

Do not assume browser wallet behavior is identical to the MeshWallet testing interface.

Actual 1AM compatibility must be tested using the installed wallet version.

## 21. Incorrect Wallet Identity

### Symptoms

- Expected signer remains missing.
- Wallet connects successfully but cannot authorize an operation.
- Payment key hash differs from the configured institutional identity.

### Resolution

Verify:

- Connected wallet account.
- Intended Preprod network.
- Correct payment address.
- Payment verification key hash.
- Authenticated application role.

Cardano testnet network ID zero does not distinguish Preprod from Preview.

Do not use staking key hashes in place of payment verification key hashes.

## 22. Supervisor Replacement Causes Authorization Failure

After a Supervisor Registry update, Evidence operations must reference the current Registry state.

Previously constructed transactions may reference a Registry UTxO that has been consumed.

### Resolution

Retrieve and verify the latest Supervisor Registry UTxO.

Resolve the current Supervisor identity.

Rebuild any invalidated transaction and obtain fresh signatures.

Do not modify the Evidence contract merely because the active Supervisor changes.

## 23. Invalid Evidence State Transition

### Possible causes

- Transfer already pending.
- Accepting institution is not the intended recipient.
- Institution does not have current custody.
- Examiner assignment attempted by a Police institution.
- Examination report submitted by an unassigned examiner.
- Report commitment already exists.
- Event commitment has not changed.

### Resolution

Decode the current Evidence datum and compare it against the operation's preconditions.

Use the appropriate SDK transaction construction function.

Do not manually modify on-chain state or bypass the validator.

Refer to the Transaction Workflows documentation for the expected state transitions.

## 24. Bigint JSON Serialization Failure

### Example error

```text
TypeError: Do not know how to serialize a BigInt
```

### Resolution

Convert bigint values to decimal strings during serialization.

```typescript
const json = JSON.stringify(
    datum,
    (_key, value) =>
        typeof value === "bigint"
            ? value.toString()
            : value
);
```

Restore bigint values explicitly when required.

Avoid converting blockchain quantities to floating-point numbers.

## 25. Submission or Confirmation Timeout

A timeout does not prove that a transaction failed.

### Resolution

Persist the expected transaction body hash before submission.

When the result is uncertain:

1. Retrieve information for the original transaction ID.
2. Verify the relevant current blockchain state.
3. Verify whether reserved inputs were consumed.
4. Reconcile the local workflow status.
5. Rebuild only when the original transaction outcome is understood.

Never immediately submit another transaction with different inputs solely because the original request timed out.

## 26. Provider Evaluation Unavailable

The SDK supports both remote Blockfrost evaluation and local Scalus evaluation.

To select local evaluation:

```typescript
const builder = createTransactionBuilder(
    projectId,
    { evaluator: "scalus" }
);
```

Scalus still depends on access to resolved blockchain inputs.

Switching to Scalus does not independently replace Blockfrost data retrieval or transaction submission.

Network-specific cost model compatibility must also be considered.

## 27. Safe Debugging Information

When reporting an integration issue, include:

- SDK version.
- Cardano network.
- Operation name.
- Failure stage.
- Relevant public transaction ID.
- Expected contract address.
- Expected NFT asset unit.
- Relevant state version.
- Sanitized error message.
- Relevant validator traces.

Do not include:

- Wallet mnemonics.
- Private keys.
- Full provider credentials.
- Authentication tokens.
- Confidential evidence files.
- Sensitive case metadata.
- Unnecessary session cookies or HTTP headers.

## 28. Recommended Recovery Principles

- Preserve Smart Contract security rules.
- Use the shared SDK transaction builder.
- Verify the current blockchain state.
- Reserve inputs before transaction construction.
- Reconcile uncertain submissions before retrying.
- Collect fresh signatures whenever a transaction body changes.
- Verify the resulting state before updating application records.
- Keep test identities separate from institutional identities.
- Treat provider responses as potentially delayed.
- Maintain persistent operational and audit records.

## 29. Known Prototype Limitations

The current SDK is a verified Cardano Preprod prototype integration layer.

It is not a fully managed institutional blockchain service.

The following remain application-level or future development requirements:

- Actual browser-wallet compatibility verification.
- Institutional Treasury signing infrastructure.
- Persistent UTxO management.
- Provider migration.
- Dynamic institution enrollment.
- Administrator and Treasury rotation.
- Evidence transfer cancellation.
- Report amendment.
- Full on-chain custody privacy.
- Native atomic coordination with Midnight.
- Independent security auditing.

These limitations should be considered when extending EviTrace beyond its verified prototype scope.