# EviTrace Blockchain SDK — API Reference

## 1. Overview

The `@evitrace/blockchain-sdk` package exposes reusable TypeScript interfaces and functions for integrating Cardano blockchain operations into EviTrace applications.

All application integrations should use the public package entry point:

```typescript
import {
    createCardanoProvider,
    createTransactionBuilder,
    createCardanoDeploymentConfig,
} from "@evitrace/blockchain-sdk";
```

The SDK does not require access to institutional private keys. Applications are responsible for obtaining wallet signatures independently.

## 2. Provider and Transaction Builder

### createCardanoProvider

```typescript
createCardanoProvider(projectId: string)
```

Creates a Blockfrost provider configured for Cardano Preprod.

**Parameters**

| Parameter | Description |
|---|---|
| projectId | Valid Blockfrost Preprod project ID |

**Example**

```typescript
const provider = createCardanoProvider(projectId);
```

Common provider operations:

```typescript
await provider.fetchAddressUTxOs(address);

await provider.fetchAddressUTxOs(address, assetUnit);

await provider.fetchUTxOs(transactionId);

await provider.fetchTxInfo(transactionId);
```

Transaction output retrieval by transaction ID may return historical outputs that have already been spent. Use current address UTxO queries and backend reconciliation when selecting transaction inputs.

### createTransactionBuilder

```typescript
createTransactionBuilder(
    projectId: string,
    options?: {
        evaluator?: "blockfrost" | "scalus";
    }
)
```

Creates a fresh Mesh transaction builder with Treasury-aware coin selection.

**Example**

```typescript
const builder = createTransactionBuilder(
    projectId,
    {
        evaluator: "blockfrost",
    }
);
```

The default evaluator is Blockfrost.

Both evaluator strategies have passed integration evaluation checks using actual Preprod state.

Always create a fresh builder for each transaction.

## 3. Fundamental Blockchain Types

| Type | Representation |
|---|---|
| HexString | Hexadecimal string |
| VerificationKeyHash | 28-byte payment verification key hash |
| PolicyId | 28-byte script policy identifier |
| AssetName | NFT asset name; 32 bytes in EviTrace |
| Commitment | 32-byte cryptographic commitment |
| CardanoNetworkId | 0 or 1 |
| CardanoNetwork | preprod, preview, or mainnet |

Network ID zero represents Cardano testnet addresses. Network ID one represents Mainnet addresses.

Although deployment types support multiple networks, the current provider and transaction construction integration targets Preprod.

### OutputReference

```typescript
interface OutputReference {
    transactionId: string;
    outputIndex: number;
}
```

Identifies a specific transaction output.

### InstitutionKind

```typescript
enum InstitutionKind {
    Police = 0,
    GovernmentAnalyst = 1,
}
```

### Institution

```typescript
interface Institution {
    kind: InstitutionKind;
    treasury: VerificationKeyHash;
    registryPolicyId: PolicyId;
    registryAssetName: AssetName;
}
```

Represents an institution's trusted on-chain authorization configuration.

### SupervisorRegistryDatum

```typescript
interface SupervisorRegistryDatum {
    supervisor: VerificationKeyHash;
    version: bigint;
}
```

### EvidenceAssetId

```typescript
interface EvidenceAssetId {
    policyId: PolicyId;
    assetName: AssetName;
}
```

### EvidenceDatum

```typescript
interface EvidenceDatum {
    assetName: AssetName;
    caseLinkCommitment: Commitment;
    evidenceCommitment: Commitment;
    custodian: VerificationKeyHash;
    assignedExaminer: VerificationKeyHash | null;
    pendingRecipient: VerificationKeyHash | null;
    reportCommitment: Commitment | null;
    eventCommitment: Commitment;
    version: bigint;
}
```

The custodian is represented by the institution's Treasury payment key hash.

The Treasury identity represents institutional custody in the contract state. It does not identify the physical location of the evidence.

## 4. Deployment and Contract Parameterization

### createCardanoDeploymentConfig

Generates a deterministic shared deployment configuration.

```typescript
const deployment = createCardanoDeploymentConfig({
    network: "preprod",
    institutions: [
        {
            id: "police-a",
            kind: InstitutionKind.Police,
            administrator: administratorHash,
            treasury: treasuryHash,
            seed: registrySeed,
        },
    ],
});
```

This example demonstrates the input structure. A complete application deployment must include all participating custody institutions.

The resulting `CardanoDeploymentConfig` contains:

| Field | Description |
|---|---|
| network | Configured Cardano network |
| networkId | Numeric network identifier |
| institutions | Configured institutional Registries |
| evidence | Parameterized shared Evidence contract |

### DeployedInstitution

Each configured institution contains:

| Field | Description |
|---|---|
| id | Application-level institution identifier |
| administrator | Institutional Administrator key hash |
| seed | Original Registry seed reference |
| institution | Trusted on-chain institution configuration |
| registry | Parameterized Registry contract configuration |

The name DeployedInstitution does not guarantee that the Registry NFT has already been initialized on-chain.

### parameterizeSupervisorRegistry

```typescript
const registry = parameterizeSupervisorRegistry(
    {
        administrator: administratorHash,
        treasury: treasuryHash,
        seed: registrySeed,
    },
    0
);
```

Generates the parameterized Supervisor Registry script and Registry NFT identity.

The returned configuration contains:

- script
- policyId
- address
- networkId
- registryAssetName
- registryAssetUnit

### parameterizeEvidenceContract

```typescript
const evidence = parameterizeEvidenceContract(
    {
        institutions: trustedInstitutions,
    },
    0
);
```

Generates the shared Evidence contract using the supplied trusted institution configuration.

The returned configuration contains:

- script
- policyId
- address
- networkId

Application developers should normally use createCardanoDeploymentConfig instead of independently parameterizing contracts.

## 5. NFT Asset Identity Functions

### deriveAssetName

```typescript
const assetName = deriveAssetName(seed);
```

Derives a deterministic 32-byte asset name from an output reference using the same CBOR serialization and BLAKE2b-256 hashing procedure as the Aiken contracts.

### createEvidenceAssetId

```typescript
const assetId = createEvidenceAssetId(
    deployment.evidence.policyId,
    evidenceSeed
);
```

Creates the complete Evidence NFT identity.

### toAssetUnit

```typescript
const assetUnit = toAssetUnit(assetId);
```

Converts the policy ID and asset name into the concatenated asset unit used by Cardano providers.

### fromAssetUnit

```typescript
const assetId = fromAssetUnit(assetUnit);
```

Parses an EviTrace asset unit into its policy ID and asset name.

## 6. Transaction Funding

```typescript
interface TransactionFunding {
    treasury: VerificationKeyHash;
    changeAddress: string;
    fundingUtxos: UTxO[];
    collateral: UTxO;
}
```

UTxO is the Mesh SDK transaction output type.

The integrating application must provide:

- The authorized Treasury identity.
- A Treasury-controlled change address.
- Available ordinary funding UTxOs.
- A separate ADA-only collateral UTxO.

Reserved seed UTxOs must be excluded from unrelated transactions.

Already-spent inputs, duplicate inputs, and collateral reused as ordinary funding must not be supplied.

### Transaction Utility Functions

| Function | Purpose |
|---|---|
| getUtxoReference | Extract an OutputReference from a UTxO |
| isSameOutputReference | Compare two output references |
| assertTreasuryAddress | Verify Treasury address ownership by payment credential |
| assertTransactionFunding | Validate the supplied funding structure |
| configureTransactionFunding | Configure funding, collateral, and change |
| addRequiredSigners | Configure required signer hashes |
| assertStateUtxo | Validate the expected state address, NFT, value, and inline datum |

These utilities do not independently guarantee that supplied UTxOs remain unspent on the live ledger.

## 7. Supervisor Registry Transaction API

### buildInitializeSupervisorRegistryTx

Constructs an unsigned Supervisor Registry initialization transaction.

```typescript
const result =
    await buildInitializeSupervisorRegistryTx(
        builder,
        {
            institution,
            funding,
            initialSupervisor: supervisorHash,
            lockedLovelace: 3000000n,
        }
    );
```

**Input**

| Field | Description |
|---|---|
| institution | Configured institutional Registry deployment |
| funding | Treasury funding configuration |
| initialSupervisor | Initial Supervisor payment key hash |
| lockedLovelace | ADA quantity locked at the Registry contract, expressed in lovelace |

**Required signers**

Administrator and Treasury.

The designated Registry seed must be present among the supplied funding UTxOs.

**Result**

- unsignedTx
- registryPolicyId
- registryAssetName
- registryAssetUnit
- registryAddress
- requiredSigners

### buildUpdateSupervisorTx

Constructs an unsigned Supervisor replacement transaction.

```typescript
const result = await buildUpdateSupervisorTx(
    builder,
    {
        institution,
        funding,
        registryUtxo,
        newSupervisor: replacementSupervisorHash,
    }
);
```

**Input**

| Field | Description |
|---|---|
| institution | Configured institutional deployment |
| funding | Treasury funding |
| registryUtxo | Current genuine Registry state |
| newSupervisor | Replacement Supervisor payment key hash |
| lockedLovelace | Optional continuing Registry lovelace quantity |

The locked ADA quantity must not decrease.

The replacement Supervisor must differ from the Administrator, Treasury, and current Supervisor.

**Required signers**

Administrator and Treasury.

**Result**

- unsignedTx
- registryAssetUnit
- registryAddress
- previousSupervisor
- newSupervisor
- previousVersion
- newVersion
- requiredSigners

## 8. Evidence Registration API

### buildRegisterEvidenceTx

Constructs an unsigned Evidence NFT registration transaction.

```typescript
const result = await buildRegisterEvidenceTx(
    builder,
    {
        deployment,
        institutionId: "police-a",
        funding,
        registryUtxo,
        seed: evidenceSeed,
        officer: officerHash,
        caseLinkCommitment,
        evidenceCommitment,
        eventCommitment,
        lockedLovelace: 3000000n,
    }
);
```

**Input**

| Field | Description |
|---|---|
| deployment | Shared Cardano deployment configuration |
| institutionId | Registering Police institution ID |
| funding | Institutional Treasury funding |
| registryUtxo | Current institutional Supervisor Registry state |
| seed | Unique Evidence seed output reference |
| officer | Authorizing Police Officer key hash |
| caseLinkCommitment | 32-byte case relationship commitment |
| evidenceCommitment | 32-byte evidence integrity commitment |
| eventCommitment | 32-byte registration event commitment |
| lockedLovelace | ADA quantity locked with the Evidence NFT |

Only configured Police institutions may register Evidence NFTs.

**Required signers**

Police Officer, current Supervisor, and Treasury.

**Result**

- unsignedTx
- assetId
- assetUnit
- evidenceAddress
- datum
- requiredSigners

The initial Evidence version is zero.

## 9. Common Evidence State Transition Input

All Evidence spending operations share the following common fields:

```typescript
interface EvidenceSpendTxInput {
    deployment: CardanoDeploymentConfig;
    institutionId: string;
    funding: TransactionFunding;
    registryUtxo: UTxO;
    evidenceUtxo: UTxO;
    assetId: EvidenceAssetId;
    lockedLovelace?: bigint;
}
```

Each operation extends these fields with its operation-specific parameters.

The Registry state must correspond to the institution authorizing the operation.

The Evidence state must contain the genuine NFT and current inline datum.

A fresh event commitment is required for each authorized transition. The new event commitment must differ from the previous event commitment.

## 10. Evidence Transfer API

### buildInitiateEvidenceTransferTx

```typescript
const result =
    await buildInitiateEvidenceTransferTx(
        builder,
        {
            deployment,
            institutionId: "police-a",
            funding,
            registryUtxo,
            evidenceUtxo,
            assetId,
            officer: officerHash,
            recipientInstitutionId: "gad",
            eventCommitment,
        }
    );
```

Additional input fields:

- officer
- recipientInstitutionId
- eventCommitment

Requirements:

- The initiating institution must be the current custodian.
- The recipient must be another configured institution.
- No transfer may already be pending.

Required signers:

Current custodian Officer, current Supervisor, and current Treasury.

Resulting state:

- Current custodian remains unchanged.
- Pending recipient becomes the intended institution.
- Version increments by one.

### buildAcceptEvidenceTransferTx

```typescript
const result =
    await buildAcceptEvidenceTransferTx(
        builder,
        {
            deployment,
            institutionId: "gad",
            funding,
            registryUtxo,
            evidenceUtxo,
            assetId,
            officer: officerHash,
            eventCommitment,
        }
    );
```

Additional input fields:

- officer
- eventCommitment

Requirements:

- A transfer must be pending.
- The accepting institution must be the intended recipient.

Required signers:

Recipient Officer, current recipient Supervisor, and recipient Treasury.

Resulting state:

- Custodian changes to the recipient.
- Pending recipient is cleared.
- Previous examiner assignment is cleared.
- Existing report commitment is preserved.
- Version increments by one.

## 11. Examination API

### buildAssignExaminerTx

```typescript
const result = await buildAssignExaminerTx(
    builder,
    {
        deployment,
        institutionId: "gad",
        funding,
        registryUtxo,
        evidenceUtxo,
        assetId,
        officer: officerHash,
        examiner: examinerHash,
        eventCommitment,
    }
);
```

Additional input fields:

- officer
- examiner
- eventCommitment

Requirements:

- The authorizing institution must be a configured GAD institution.
- GAD must have current custody.
- No custody transfer may be pending.
- No examination report may already exist.
- The assigned examiner must satisfy the contract's identity separation requirements.

Required signers:

GAD Officer, current Supervisor, and Treasury.

Resulting state:

The assigned examiner identity is updated and the version increments.

### buildRecordReportTx

```typescript
const result = await buildRecordReportTx(
    builder,
    {
        deployment,
        institutionId: "gad",
        funding,
        registryUtxo,
        evidenceUtxo,
        assetId,
        examiner: examinerHash,
        reportCommitment,
        eventCommitment,
    }
);
```

Additional input fields:

- examiner
- reportCommitment
- eventCommitment

Requirements:

- GAD must have current custody.
- The examiner must be the currently assigned examiner.
- No custody transfer may be pending.
- An existing report commitment must not be overwritten.

Required signers:

Assigned Examiner, current GAD Supervisor, and GAD Treasury.

Resulting state:

The examination report commitment is recorded and the version increments.

## 12. Common Evidence Spending Result

The Evidence state transition functions return an EvidenceSpendTxResult containing:

| Field | Description |
|---|---|
| unsignedTx | Unsigned transaction CBOR |
| assetId | Evidence NFT identity |
| assetUnit | Concatenated NFT asset unit |
| evidenceAddress | Evidence contract address |
| previousDatum | Previous Evidence state |
| datum | Expected new Evidence state |
| requiredSigners | Required payment verification key hashes |

The returned datum describes the expected transaction output.

It does not represent a confirmed on-chain state until the transaction has been submitted, confirmed, and independently verified.

## 13. Serialization and Deserialization

The SDK provides Plutus-compatible data encoding and decoding.

### Core Serialization Functions

| Function | Purpose |
|---|---|
| serializeSupervisorRegistryParameters | Encode Registry contract parameters |
| serializeEvidenceValidatorParameters | Encode Evidence contract parameters |
| serializeSupervisorRegistryDatum | Encode Registry state |
| serializeRegistryMintAction | Encode Registry initialization redeemer |
| serializeRegistrySpendAction | Encode Registry replacement redeemer |
| serializeEvidenceDatum | Encode Evidence state |
| encodePlutusData | Encode Plutus data into CBOR |

The transaction builder functions internally handle datum and redeemer serialization.

Ordinary application integrations should not manually construct Plutus redeemers unless explicitly required.

### deserializeSupervisorRegistryDatum

```typescript
const registryDatum =
    deserializeSupervisorRegistryDatum(
        registryUtxo.output.plutusData
    );
```

Returns the current Supervisor key hash and Registry version.

### deserializeEvidenceDatum

```typescript
const evidenceDatum =
    deserializeEvidenceDatum(
        evidenceUtxo.output.plutusData
    );
```

Returns the decoded Evidence state.

Always check that the inline datum is present before decoding.

## 14. Transaction Signing and Witness API

### getTransactionBodyHash

```typescript
const transactionId = getTransactionBodyHash(
    unsignedTx
);
```

Calculates the transaction body hash used as the Cardano transaction identifier.

All required wallets must sign the same transaction body.

### verifyRequiredSignatures

```typescript
const status = await verifyRequiredSignatures(
    transactionCbor
);
```

Returns a TransactionSignatureStatus containing:

- transactionId
- requiredSigners
- signedBy
- missingSigners
- isComplete

The function cryptographically verifies transaction verification-key witnesses.

The isComplete field indicates whether the explicitly required signer hashes are satisfied. It is not a guarantee that every Cardano ledger requirement has been satisfied.

### mergeTransactionWitnesses

```typescript
const merged = await mergeTransactionWitnesses(
    unsignedTx,
    [
        officerWitness,
        supervisorWitness,
        treasuryWitness,
    ]
);
```

Combines compatible partial verification-key witness sets with the original transaction.

The original transaction body must remain unchanged.

The result extends TransactionSignatureStatus with:

```typescript
transactionCbor: string
```

Applications must inspect isComplete and missingSigners before submission.

The SDK preserves the original transaction's script-related witnesses and rejects invalid verification-key signatures.

### submitSignedTransaction

```typescript
const transactionId = await submitSignedTransaction(
    provider,
    merged.transactionCbor,
    expectedTransactionId
);
```

Verifies the required signatures and expected transaction identity before submitting the completed transaction.

The returned transaction ID indicates submission. The application must separately verify confirmation and the expected on-chain result.

## 15. Validation Functions

The SDK exposes validation helpers for hexadecimal identifiers, commitments, output references, institutional configurations, state data, and transaction funding.

Common examples include:

- assertVerificationKeyHash
- assertPolicyId
- assertCommitment
- assertOutputReference

Application developers should use the high-level transaction construction functions rather than bypassing their validation procedures.

## 16. Error Handling

Transaction construction and signing functions may throw errors when:

- Required configuration is missing.
- Supplied blockchain identifiers are malformed.
- Funding ownership is invalid.
- Required state UTxOs are missing or inconsistent.
- Institutional authorization conditions are not satisfied.
- Script evaluation fails.
- Partial witnesses are invalid.
- Required signatures are missing.
- Blockchain submission is rejected.

Applications must distinguish transaction construction failures, signature failures, submission failures, confirmation delays, and final state verification failures.

Do not treat every blockchain-related error as an instruction to immediately rebuild and resubmit.

## 17. API Boundaries

The SDK does not automatically:

- Connect browser wallets.
- Manage institutional private keys.
- Select an institution's authenticated user.
- Persist application workflow records.
- Generate production evidence commitment openings.
- Reserve UTxOs across application processes.
- Confirm transactions and reconcile application databases.
- Enforce confidential off-chain record sharing.

These responsibilities belong to the integrating applications.

The repository's TypeScript declarations remain the authoritative API contract for exact parameter types and exported interfaces.