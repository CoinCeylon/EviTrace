# EviTrace Cardano Transaction Workflows

## 1. Introduction

This guide explains the implementation of blockchain-backed EviTrace application operations.

Every transaction must use the agreed shared deployment configuration, authentic institutional wallet identities, and current blockchain state.

The examples illustrate backend integration. Application-specific authentication, database access, wallet interfaces, and transaction coordination must be supplied by the integrating application.

## 2. Standard Transaction Lifecycle

```mermaid
flowchart TD
    A[Authenticate application user]
    B[Verify institutional permissions]
    C[Retrieve current blockchain state]
    D[Select and reserve Treasury UTxOs]
    E[Construct unsigned transaction]
    F[Persist original CBOR and transaction ID]
    G[Collect required wallet signatures]
    H[Merge and verify witnesses]
    I[Submit transaction]
    J[Wait for confirmation]
    K[Verify expected on-chain state]
    L[Reconcile application database]

    A --> B --> C --> D --> E --> F
    F --> G --> H --> I --> J --> K --> L
```

The transaction must not be marked as successfully completed in the application merely because transaction submission returned a transaction ID.

## 3. Shared Backend Context

The following values are assumed throughout the examples:

```typescript
const projectId = process.env.BLOCKFROST_PROJECT_ID;

if (!projectId) {
    throw new Error("Missing Blockfrost project ID");
}

const provider = createCardanoProvider(projectId);
```

The application must additionally load:

- The agreed Cardano deployment configuration.
- Its institution identifier.
- Authenticated wallet identities.
- Reserved Treasury funding.
- The relevant current Registry state.
- The relevant current Evidence state, where applicable.

Create a fresh transaction builder for every operation:

```typescript
function createBuilder() {
    return createTransactionBuilder(
        projectId,
        { evaluator: "blockfrost" }
    );
}
```

The function above assumes projectId has been validated in the enclosing application context.

## 4. Retrieve a Genuine Current State

```typescript
async function fetchCurrentState(
    address: string,
    assetUnit: string
) {
    const utxos = await provider.fetchAddressUTxOs(
        address,
        assetUnit
    );

    const matches = utxos.filter(utxo =>
        utxo.output.address === address &&
        utxo.output.amount.some(asset =>
            asset.unit === assetUnit &&
            asset.quantity === "1"
        )
    );

    if (matches.length !== 1) {
        throw new Error("Expected one current state UTxO");
    }

    if (!matches[0].output.plutusData) {
        throw new Error("Missing inline datum");
    }

    return matches[0];
}
```

This example demonstrates basic state retrieval.

Applications must extend it with bounded retries, expected transaction reference verification, and consistency checks after recent transactions.

Historical transaction outputs must not be assumed to be current unspent outputs.

## 5. Common Signing and Submission Procedure

The following procedure applies to every supported transaction.

### Step 1: Record the unsigned transaction

```typescript
const expectedTransactionId =
    getTransactionBodyHash(result.unsignedTx);
```

Store:

- Original unsigned transaction CBOR.
- Expected transaction ID.
- Operation identifier.
- Expected required signer hashes.
- Reserved funding input references.
- Previous blockchain state reference.
- Expected new state.
- Application workflow status.

### Step 2: Collect wallet approvals

Send the same unsigned transaction to every required signer.

Each wallet must return a compatible partial verification-key witness set.

Do not send a different transaction body to different signers.

### Step 3: Merge witnesses

```typescript
const signed = await mergeTransactionWitnesses(
    result.unsignedTx,
    collectedWitnesses
);

if (!signed.isComplete) {
    throw new Error(
        `Missing signatures: ${signed.missingSigners.join(", ")}`
    );
}
```

The application must merge witnesses into its own stored original transaction rather than trusting an arbitrary replacement transaction supplied by a frontend.

### Step 4: Submit

```typescript
const transactionId = await submitSignedTransaction(
    provider,
    signed.transactionCbor,
    expectedTransactionId
);
```

Persist the submission result and reconcile uncertain responses using the original transaction ID.

### Step 5: Verify confirmation

After the transaction is included on-chain:

- Retrieve the expected current state.
- Verify that it originates from the expected transaction.
- Verify the NFT identity and script address.
- Decode the inline datum.
- Compare the confirmed datum against the expected result.
- Reconcile reserved and consumed UTxOs.
- Update application workflow status.

A block inclusion notification alone is insufficient to establish that the expected script state was produced.

## 6. Workflow A — Initialize Supervisor Registry

### Responsible institution

Each participating custody institution.

### Preconditions

- Shared deployment configuration has been generated and persisted.
- Institutional Administrator and Treasury identities are configured.
- Initial Supervisor identity is confirmed.
- The designated Registry seed is available.
- Sufficient Treasury funding and collateral are reserved.
- The Registry NFT has not already been initialized.

### Transaction construction

```typescript
const result =
    await buildInitializeSupervisorRegistryTx(
        createBuilder(),
        {
            institution,
            funding,
            initialSupervisor: supervisorHash,
            lockedLovelace: 3000000n,
        }
    );
```

### Required signatures

| Signer | Purpose |
|---|---|
| Administrator | Authorize Registry initialization |
| Treasury | Authorize funding and institutional initialization |

### Expected confirmed state

- Registry NFT quantity equals one.
- Registry NFT is held at the expected Registry script address.
- Inline datum contains the initial Supervisor identity.
- Registry version equals zero.
- Designated seed UTxO is consumed.

The example locked ADA amount is illustrative and must satisfy network output requirements.

## 7. Workflow B — Replace Supervisor

### Preconditions

- Institutional Registry is initialized.
- Current genuine Registry state has been retrieved.
- Replacement Supervisor differs from the current Supervisor, Administrator, and Treasury.

### Transaction construction

```typescript
const result = await buildUpdateSupervisorTx(
    createBuilder(),
    {
        institution,
        funding,
        registryUtxo,
        newSupervisor: replacementSupervisorHash,
    }
);
```

### Required signatures

Administrator and Treasury.

### Expected confirmed state

- Same Registry NFT.
- Same canonical Registry address.
- Replacement Supervisor identity.
- Previous Registry version plus one.
- Locked ADA quantity is not reduced.

After confirmation, subsequent Evidence transactions must reference the updated Registry UTxO.

Pending transactions referencing an outdated Registry may need to be rebuilt and signed again.

## 8. Workflow C — Register Evidence

### Responsible institution

Police A or Police B, provided that the institution is included in the shared deployment.

### Application-level preparation

Before constructing the transaction:

1. Authenticate the Police Officer.
2. Confirm the Officer's institutional membership.
3. Securely store the evidence file and case information.
4. Generate and persist the evidence commitment and case link commitment.
5. Generate the registration event commitment.
6. Reserve a unique Treasury-owned Evidence seed UTxO.
7. Retrieve the current institutional Supervisor Registry.

The commitment generation process must be consistent across participating applications.

The deterministic SHA-256 labels used by the Preprod test scripts are synthetic test data, not a production commitment protocol.

### Determine Evidence identity

```typescript
const assetId = createEvidenceAssetId(
    deployment.evidence.policyId,
    evidenceSeed
);

const assetUnit = toAssetUnit(assetId);
```

### Transaction construction

```typescript
const result = await buildRegisterEvidenceTx(
    createBuilder(),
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

### Required signatures

Police Officer, current Police Supervisor, and Police Treasury.

### Expected confirmed state

| Field | Expected value |
|---|---|
| assetName | Derived Evidence asset name |
| caseLinkCommitment | Original case relationship commitment |
| evidenceCommitment | Original evidence commitment |
| custodian | Registering Police Treasury identity |
| assignedExaminer | null |
| pendingRecipient | null |
| reportCommitment | null |
| eventCommitment | Registration event commitment |
| version | 0 |

The application must persist the Evidence asset identity and confirmed transaction output reference.

The Evidence seed is consumed and must not be reused.

## 9. Workflow D — Initiate Custody Transfer

### Responsible institution

The institution currently recorded as the custodian.

### Preconditions

- The evidence item has been registered.
- The latest Evidence state has been retrieved.
- The authorizing institution is the current custodian.
- No transfer is already pending.
- The recipient is another configured institution.
- The current institutional Supervisor Registry has been retrieved.

### Transaction construction

Example: Police A initiates transfer to GAD.

```typescript
const result =
    await buildInitiateEvidenceTransferTx(
        createBuilder(),
        {
            deployment,
            institutionId: "police-a",
            funding: policeFunding,
            registryUtxo: policeRegistryUtxo,
            evidenceUtxo,
            assetId,
            officer: policeOfficerHash,
            recipientInstitutionId: "gad",
            eventCommitment,
        }
    );
```

### Required signatures

Current custodian Officer, current Supervisor, and Treasury.

### Expected confirmed state

- Current custodian remains Police A.
- Pending recipient becomes the GAD Treasury identity.
- Evidence NFT identity remains unchanged.
- Evidence and case link commitments remain unchanged.
- Existing examiner and report information is preserved.
- Event commitment is updated.
- Version increments by one.

### Application responsibilities

After confirmation, notify the intended recipient through an authenticated backend interface.

The recipient should receive the information required to identify and verify the transfer.

Confidential case information must be shared according to the applicable off-chain access rules.

Transfer initiation does not establish that the physical evidence has already been received.

## 10. Workflow E — Accept Custody Transfer

### Responsible institution

The intended recipient.

### Preconditions

- The Evidence state contains a pending recipient.
- The pending recipient matches the accepting institution's Treasury identity.
- The recipient has verified the relevant transfer documentation.
- The latest Evidence state and recipient Registry are available.

### Transaction construction

```typescript
const result =
    await buildAcceptEvidenceTransferTx(
        createBuilder(),
        {
            deployment,
            institutionId: "gad",
            funding: gadFunding,
            registryUtxo: gadRegistryUtxo,
            evidenceUtxo,
            assetId,
            officer: gadOfficerHash,
            eventCommitment,
        }
    );
```

### Required signatures

Recipient Officer, current recipient Supervisor, and recipient Treasury.

### Expected confirmed state

- Custodian changes to GAD.
- Pending recipient becomes null.
- Previous examiner assignment becomes null.
- Original evidence and case link commitments are preserved.
- Existing report commitment is preserved.
- Version increments by one.

The application should mark custody transfer as completed only after verifying the expected on-chain state and satisfying its physical evidence receipt procedures.

## 11. Workflow F — Assign Examiner

### Responsible institution

Government Analyst Department.

### Preconditions

- GAD is the current custodian.
- No custody transfer is pending.
- No report commitment has already been recorded.
- The examiner belongs to the appropriate authorized application role.
- The examiner identity satisfies the contract's identity separation requirements.

### Transaction construction

```typescript
const result = await buildAssignExaminerTx(
    createBuilder(),
    {
        deployment,
        institutionId: "gad",
        funding: gadFunding,
        registryUtxo: gadRegistryUtxo,
        evidenceUtxo,
        assetId,
        officer: gadOfficerHash,
        examiner: examinerHash,
        eventCommitment,
    }
);
```

### Required signatures

GAD Officer, current GAD Supervisor, and GAD Treasury.

### Expected confirmed state

- Assigned examiner becomes the selected examiner.
- GAD remains the custodian.
- Pending recipient remains null.
- Report commitment remains null.
- Original evidence commitments are preserved.
- Version increments by one.

The current contract permits authorized examiner replacement before report recording, subject to its validation conditions.

## 12. Workflow G — Record Examination Report

### Responsible institution

Government Analyst Department.

### Preconditions

- GAD has current custody.
- An examiner has been assigned.
- The authorizing examiner matches the current assigned examiner.
- No transfer is pending.
- No report commitment already exists.

### Application-level preparation

- Securely store the examination report.
- Generate and persist its cryptographic commitment.
- Generate a report-recording event commitment.
- Verify the authenticated examiner's role and wallet identity.

### Transaction construction

```typescript
const result = await buildRecordReportTx(
    createBuilder(),
    {
        deployment,
        institutionId: "gad",
        funding: gadFunding,
        registryUtxo: gadRegistryUtxo,
        evidenceUtxo,
        assetId,
        examiner: examinerHash,
        reportCommitment,
        eventCommitment,
    }
);
```

### Required signatures

Assigned Examiner, current GAD Supervisor, and GAD Treasury.

### Expected confirmed state

- Report commitment equals the supplied report commitment.
- Examiner assignment remains preserved.
- GAD remains the custodian.
- Original evidence and case link commitments remain preserved.
- Version increments by one.

The current contract does not permit overwriting an existing examination report commitment.

Any future report amendment mechanism requires a separately designed and validated protocol.

## 13. Verified Positive Workflow

The following sequence was successfully executed on Cardano Preprod.

| Evidence version | Operation | Custodian | Pending recipient | Examiner | Report |
|---|---|---|---|---|---|
| 0 | Register evidence | Police | None | None | None |
| 1 | Initiate transfer | Police | GAD | None | None |
| 2 | Accept transfer | GAD | None | None | None |
| 3 | Assign examiner | GAD | None | Assigned | None |
| 4 | Record report | GAD | None | Assigned | Committed |

This is the tested reference scenario, not a mandatory sequence for every possible Evidence lifecycle.

The contract supports additional permitted custody transitions according to its validation rules.

## 14. Signer Requirements Summary

| Operation | Required signers |
|---|---|
| Initialize Registry | Administrator + Treasury |
| Replace Supervisor | Administrator + Treasury |
| Register Evidence | Police Officer + Current Supervisor + Treasury |
| Initiate Transfer | Current Custodian Officer + Current Supervisor + Treasury |
| Accept Transfer | Recipient Officer + Current Supervisor + Treasury |
| Assign Examiner | GAD Officer + Current Supervisor + Treasury |
| Record Report | Assigned Examiner + Current Supervisor + Treasury |

Operational roles must be authenticated and associated with their expected payment key hashes at the application level.

Smart Contract signature verification does not independently establish an individual's organizational employment or legal authority.

## 15. Recommended Application Transaction Statuses

Applications should maintain their own transaction coordination state.

Suggested statuses:

- DRAFT
- BUILDING
- AWAITING_SIGNATURES
- READY_FOR_SUBMISSION
- SUBMITTED
- CONFIRMED
- VERIFIED
- FAILED
- RECONCILIATION_REQUIRED

These statuses are proposed application-level conventions, not SDK-provided enums.

A transaction should only reach VERIFIED after the expected on-chain state has been independently checked.

## 16. Concurrent Transaction Handling

Multiple transactions must not attempt to consume the same Treasury funding input or Evidence state UTxO.

The application backend should implement persistent reservations for:

- Ordinary Treasury funding inputs.
- Evidence seed UTxOs.
- Evidence state inputs.
- Registry state inputs during Registry updates.
- Collateral where concurrent use could create conflicts.

Before submission, verify that the transaction's required inputs remain available.

If a transaction becomes invalid because its state or funding inputs were consumed, rebuild it using current state and collect new signatures.

Previously collected signatures cannot be reused for a different transaction body.

## 17. Provider Indexing and Confirmation

Provider queries may temporarily return stale data after confirmation.

The Preprod tests encountered:

- Newly created state UTxOs not immediately appearing in address queries.
- Previously consumed Treasury UTxOs temporarily appearing available.

The testing scripts addressed these problems using bounded retries and in-memory consumed-input tracking.

Application backends must implement persistent transaction reconciliation and UTxO management rather than relying exclusively on test-level in-memory tracking.

Do not immediately resubmit when a provider request times out. First reconcile the original transaction ID and ledger state.

## 18. Oversight Verification Workflow

The Oversight application can verify evidence without modifying on-chain state.

Suggested verification process:

1. Resolve the Evidence asset identity.
2. Retrieve the current Evidence state.
3. Decode and validate the inline datum.
4. Retrieve relevant historical transactions.
5. Reconstruct the sequence of Evidence state transitions.
6. Verify supplied evidence and report commitment openings.
7. Obtain authorized off-chain records from the relevant institutions.
8. Present the combined audit information.

The current Evidence datum records the latest state rather than storing the complete historical event list.

Historical custody reconstruction requires transaction history and associated off-chain records.

Public blockchain information remains observable independently of application access restrictions.

## 19. Integration Security Requirements

- Authenticate users before allowing transaction construction or signing.
- Verify that wallet identities match authenticated application roles.
- Use the latest genuine Supervisor Registry state.
- Keep institutional wallet secrets outside the shared SDK.
- Preserve the original transaction body throughout signing.
- Reject invalid and incomplete witness sets.
- Protect reserved transaction inputs against concurrent use.
- Never place confidential evidence files directly on Cardano.
- Verify confirmed blockchain state before finalizing application records.
- Maintain recovery procedures for uncertain transaction outcomes.

## 20. Reference Implementation

The repository contains a verified Preprod lifecycle test:

```text
packages/blockchain-sdk/scripts/test-preprod-evidence-lifecycle.mjs
```

It demonstrates:

- Supervisor replacement.
- Evidence registration.
- Independent partial wallet signing.
- Signature merging and verification.
- Transaction submission.
- Confirmation and state retrieval.
- Two-phase custody transfer.
- Examiner assignment.
- Report recording.
- Final Evidence datum assertions.

The script uses temporary test identities and a fixed two-institution deployment.

Application developers should use it as a reference for transaction orchestration, not execute it unchanged against their institutional wallets.