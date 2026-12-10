# EviTrace Backend Integration Guide

## 1. Overview

EviTrace consists of independent institutional applications that integrate with a common blockchain infrastructure.

Each application maintains its own backend, frontend, database, authentication mechanisms, and authorized institutional records.

The shared Blockchain SDK provides Cardano transaction construction and verification functionality.

Application developers remain responsible for backend orchestration, wallet integration, confidential evidence management, transaction coordination, and inter-institutional communication.

## 2. Application Responsibilities

| Application | Blockchain responsibilities |
|---|---|
| Police A | Evidence registration, Registry management, custody transfers |
| Police B | Evidence registration, Registry management, custody transfers |
| GAD | Registry management, custody transfers, examiner assignment, examination report recording |
| Oversight | Read-only blockchain verification and authorized audit reconstruction |

Both Police institutions and GAD must be included in the shared deployment configuration if they participate in evidence custody.

The Oversight application does not require custody authority merely to verify blockchain records.

## 3. Recommended Backend Architecture

```mermaid
flowchart TD
    FE[Application Frontend]
    API[Authenticated Backend API]
    AUTH[Authentication and Authorization]
    DB[(Application Database)]
    FILES[Secure Evidence Storage]
    TX[Transaction Coordination Service]
    WALLET[Institutional Wallet Approval]
    SDK[Blockchain SDK]
    PROVIDER[Blockchain Provider]
    CARDANO[Cardano Preprod]

    FE --> API
    API --> AUTH
    API --> DB
    API --> FILES
    API --> TX

    TX --> DB
    TX --> SDK
    TX --> WALLET

    SDK --> PROVIDER
    PROVIDER --> CARDANO
```

This is a recommended application architecture rather than a mandatory SDK-provided framework.

Applications may organize their internal backend services differently while preserving the security and transaction lifecycle requirements.

## 4. Suggested Backend Service Separation

A possible backend directory structure is:

```text
src/
├── config/
│   ├── blockchain.ts
│   └── cardano-deployment.json
├── services/
│   ├── blockchain.service.ts
│   ├── evidence.service.ts
│   ├── commitment.service.ts
│   ├── transaction.service.ts
│   ├── treasury.service.ts
│   └── institution.service.ts
├── controllers/
├── routes/
├── middleware/
├── repositories/
└── models/
```

This structure is illustrative.

Existing application architecture and naming conventions should be preserved where possible.

## 5. Blockchain Configuration

The backend should maintain:

- A valid Cardano Preprod provider configuration.
- The agreed shared deployment configuration.
- Its own application institution identifier.
- Authorized institutional wallet identities.
- Secure access to its transaction coordination database.

Example provider initialization:

```typescript
import {
    createCardanoProvider,
    createTransactionBuilder,
} from "@evitrace/blockchain-sdk";

const projectId = process.env.BLOCKFROST_PROJECT_ID;

if (!projectId) {
    throw new Error("Missing Blockfrost project ID");
}

export const provider =
    createCardanoProvider(projectId);

export function createBuilder() {
    return createTransactionBuilder(
        projectId!,
        { evaluator: "blockfrost" }
    );
}
```

Never expose the Blockfrost project ID to browser clients.

Create a new transaction builder for every blockchain operation.

## 6. Institutional Authorization

The backend must authenticate application users before allowing blockchain operations.

Maintain an association between:

- Application user identifier.
- Institution identifier.
- Institutional role.
- Verified wallet payment key hash.
- Account authorization status.

The backend must obtain the active Supervisor identity from the current genuine Supervisor Registry UTxO when constructing an Evidence operation.

The Smart Contracts verify configured institutional identities, Registry state, transaction conditions, and signatures.

The contracts do not maintain a complete organizational employee directory.

Application-level role membership must therefore be validated independently.

## 7. Evidence Storage

Confidential evidence files and sensitive case information must remain off-chain.

The backend should maintain appropriate access-controlled evidence storage and metadata.

Recommended responsibilities include:

- Evidence file upload and validation.
- Secure evidence storage.
- Evidence integrity verification.
- Case metadata management.
- Access-controlled report storage.
- Audit logging.
- Backup and recovery procedures.

Actual evidence files, personal information, and confidential examination reports must not be inserted directly into public Cardano transaction data.

## 8. Evidence Commitment Design

The Cardano SDK accepts 32-byte hexadecimal commitments.

It does not define or automatically implement a complete application-level commitment generation protocol.

Participating applications must agree on a consistent versioned commitment scheme before exchanging evidence.

A recommended design uses:

- Cryptographic hashing.
- Cryptographically random salts.
- Domain separation.
- Unambiguous canonical encoding.
- Explicit commitment protocol versions.

The proposed examples in this section are application-level design recommendations and are not yet a verified shared commitment implementation.

### Evidence File Integrity

Calculate a SHA-256 digest of the original evidence file.

```typescript
import { createHash } from "node:crypto";

const fileDigest = createHash("sha256")
    .update(fileBuffer)
    .digest("hex");
```

The file digest can be incorporated into a salted evidence commitment.

A cryptographic digest detects content changes relative to the original recorded digest. It does not prove that the original file was authentic or collected lawfully.

### Case Commitment

A case commitment may be generated from:

```text
H(
    domain = "evitrace:case:v1",
    canonicalCaseMetadata,
    randomCaseSalt
)
```

The case metadata and salt remain off-chain.

The current Cardano contract does not contain a separate Case Registry.

### Evidence Commitment

A proposed evidence commitment structure is:

```text
H(
    domain = "evitrace:evidence:v1",
    evidenceFileDigest,
    randomEvidenceSalt
)
```

The commitment opening must remain available to authorized verifiers.

### Case Link Commitment

The case relationship can be committed using:

```text
H(
    domain = "evitrace:case-link:v1",
    caseCommitment,
    evidencePolicyId,
    evidenceAssetName,
    randomLinkSalt
)
```

The Evidence NFT identity can be calculated before transaction submission using the selected seed and configured Evidence policy ID.

### Examination Report Commitment

A proposed report commitment structure is:

```text
H(
    domain = "evitrace:report:v1",
    evidencePolicyId,
    evidenceAssetName,
    reportFileDigest,
    randomReportSalt
)
```

### Event Commitment

Each authorized evidence operation should produce a new event commitment.

A proposed event commitment includes:

```text
H(
    domain = "evitrace:event:v1",
    evidenceAssetIdentity,
    operationType,
    previousStateReference,
    previousVersion,
    relevantOperationMetadata,
    randomEventSalt
)
```

The registration operation requires a separately defined encoding for the absence of a previous Evidence state.

The current Smart Contracts enforce commitment structure and applicable state preservation rules. They do not independently recompute or authenticate confidential commitment openings.

### Commitment Interoperability Requirements

All applications must agree on:

- Hash algorithm.
- Domain strings.
- Canonical encoding.
- Field order.
- Salt lengths.
- Optional field representation.
- Integer representation.
- Protocol versioning.
- Cross-language test vectors.

Do not implement commitment generation by concatenating ambiguous variable-length strings.

A formal commitment protocol and shared compatibility tests should be established before treating these examples as an interoperable production specification.

## 9. Recommended Database Records

Applications should maintain appropriate records for blockchain-backed operations.

### Evidence Record

Suggested fields:

| Field | Purpose |
|---|---|
| evidence_id | Local evidence identifier |
| case_id | Local case relationship |
| policy_id | Evidence NFT policy |
| asset_name | Evidence NFT asset name |
| evidence_commitment | Current evidence integrity commitment |
| case_link_commitment | Evidence-to-case commitment |
| current_state_tx_id | Last verified state transaction |
| current_state_output_index | Last verified state output index |
| current_version | Last verified on-chain version |
| custodian | Last verified institutional custodian |
| pending_recipient | Last verified pending recipient |
| assigned_examiner | Current assigned examiner |
| report_commitment | Recorded report commitment |
| verification_status | Local reconciliation status |

The local record is a synchronized representation of blockchain state and must not override the actual ledger state.

### Transaction Coordination Record

Suggested fields:

| Field | Purpose |
|---|---|
| operation_id | Unique application operation identifier |
| operation_type | Requested blockchain action |
| evidence_id | Associated evidence record |
| unsigned_tx_cbor | Original unsigned transaction |
| expected_tx_id | Transaction body hash |
| required_signers | Required payment key hashes |
| collected_signatures | Verified partial witness records |
| reserved_inputs | Reserved UTxO references |
| expected_state | Expected resulting datum |
| status | Transaction coordination status |
| created_at | Request creation time |
| updated_at | Last status update |
| last_error | Latest relevant error |

### Commitment Opening Record

Suggested fields:

- Associated evidence or report identifier.
- Commitment type.
- Commitment protocol version.
- Original canonical data or file digest.
- Random salt.
- Generated commitment.
- Access-control information.

Commitment openings may contain confidential information and must be protected accordingly.

These database records are recommended models, not mandatory SDK-defined database schemas.

## 10. Treasury Funding Management

The application backend must obtain current Treasury UTxOs through the configured blockchain provider.

```typescript
const treasuryUtxos =
    await provider.fetchAddressUTxOs(
        treasuryAddress
    );
```

The backend must separate:

- Available regular funding UTxOs.
- Reserved Registry seeds.
- Reserved Evidence seeds.
- Dedicated collateral.
- Inputs reserved by pending transactions.
- Inputs already consumed by confirmed transactions.

Construct the SDK funding object only after verifying availability and ownership.

```typescript
const funding = {
    treasury: treasuryPaymentKeyHash,
    changeAddress: treasuryAddress,
    fundingUtxos: availableFundingUtxos,
    collateral: collateralUtxo,
};
```

The SDK validates the supplied funding structure.

It does not provide persistent cross-process UTxO locking.

## 11. Persistent UTxO Reservation

Two concurrent operations must not attempt to consume the same regular funding input or Evidence state UTxO.

Applications should maintain a persistent UTxO reservation mechanism.

A suggested reservation record contains:

- Transaction hash.
- Output index.
- Reserving operation identifier.
- Reservation purpose.
- Reservation status.
- Reservation creation time.
- Reconciliation information.

The combination of transaction hash and output index should uniquely identify an input reservation.

Database transactions and concurrency controls should be used to prevent multiple operations from simultaneously acquiring the same exclusive reservation.

Registry reference inputs are not ordinarily consumed by Evidence operations. They may nevertheless become outdated if the Registry is updated concurrently.

Collateral reuse policies must account for the possibility that collateral can be consumed by a phase-two-invalid transaction.

## 12. Transaction Coordination Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> BUILDING
    BUILDING --> AWAITING_SIGNATURES
    AWAITING_SIGNATURES --> READY_FOR_SUBMISSION
    READY_FOR_SUBMISSION --> SUBMITTED
    SUBMITTED --> CONFIRMED
    CONFIRMED --> VERIFIED
    VERIFIED --> [*]

    BUILDING --> FAILED
    AWAITING_SIGNATURES --> FAILED
    SUBMITTED --> RECONCILIATION_REQUIRED
    CONFIRMED --> RECONCILIATION_REQUIRED
    RECONCILIATION_REQUIRED --> VERIFIED
    RECONCILIATION_REQUIRED --> FAILED
```

These states are suggested application-level workflow statuses.

The backend must distinguish submission, confirmation, and successful resulting-state verification.

A transaction with uncertain submission status must not be blindly rebuilt and submitted again.

## 13. Prepare an Evidence Registration Request

A registration request should follow this sequence:

1. Authenticate the Police Officer.
2. Validate institutional permissions.
3. Securely store the evidence file.
4. Reserve a unique available Treasury seed.
5. Derive the Evidence NFT identity.
6. Generate and persist the agreed commitments.
7. Retrieve the current institutional Registry.
8. Select and reserve transaction funding.
9. Construct the unsigned registration transaction.
10. Persist the original transaction and expected state.
11. Collect Officer, Supervisor, and Treasury signatures.
12. Merge and verify the witnesses.
13. Submit and confirm the transaction.
14. Verify the resulting Evidence state.
15. Update the local evidence record.

The operation should remain recoverable if application execution stops between blockchain submission and local database updates.

## 14. Suggested Backend API Endpoints

The following routes illustrate a possible integration interface:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/blockchain/registry/initialize | Prepare Registry initialization |
| POST | /api/blockchain/registry/update | Prepare Supervisor replacement |
| POST | /api/blockchain/evidence/register | Prepare Evidence registration |
| POST | /api/blockchain/evidence/:id/transfer/initiate | Prepare custody transfer |
| POST | /api/blockchain/evidence/:id/transfer/accept | Prepare transfer acceptance |
| POST | /api/blockchain/evidence/:id/examiner/assign | Prepare examiner assignment |
| POST | /api/blockchain/evidence/:id/report/record | Prepare report recording |
| GET | /api/blockchain/transactions/:id | Retrieve transaction status |
| POST | /api/blockchain/transactions/:id/witnesses | Submit a partial witness |
| POST | /api/blockchain/transactions/:id/submit | Submit authorized transaction |
| GET | /api/blockchain/evidence/:id/state | Retrieve verified Evidence state |

These endpoints are proposals, not existing SDK routes or mandatory replacements for the current application APIs.

Application teams should integrate the required functionality into their existing backend routes.

## 15. Return Signing Requests to Frontend Applications

A backend response for an unsigned transaction may contain:

```json
{
    "operationId": "example-operation-id",
    "transactionId": "expected-transaction-id",
    "unsignedTx": "unsigned-transaction-cbor",
    "requiredSigners": [
        "officer-payment-key-hash",
        "supervisor-payment-key-hash",
        "treasury-payment-key-hash"
    ],
    "status": "AWAITING_SIGNATURES"
}
```

The backend must retain its own original transaction representation.

The frontend must not be allowed to replace the original transaction with a modified transaction.

## 16. Receive and Verify Partial Witnesses

An example witness submission body is:

```json
{
    "witnessCbor": "partial-transaction-witness-cbor"
}
```

The authenticated user and expected wallet identity should be resolved by the backend rather than trusted solely from request fields.

Before recording an approval:

- Load the original transaction.
- Verify the submitted witness cryptographically.
- Confirm the expected signer identity is present.
- Confirm the signer is authorized for the application operation.
- Prevent unauthorized duplicate approvals.
- Update the current signature status.

The SDK's witness merging and signature verification functions provide the cryptographic verification layer.

## 17. Inter-Institutional Communication

Police A, Police B, and GAD maintain independent application backends and databases.

Institutions should communicate through authenticated HTTPS APIs rather than directly accessing each other's databases.

A custody transfer notification may include:

- Evidence asset identity.
- Transfer initiation transaction ID.
- Expected Evidence state version.
- Sender institution identifier.
- Intended recipient identifier.
- Authorized transfer documentation references.
- Operation correlation identifier.

The recipient must independently verify the corresponding on-chain Evidence state.

A sender's API response is not sufficient proof that the blockchain transfer was authorized or completed.

## 18. Two-Phase Custody Coordination

```mermaid
sequenceDiagram
    participant P as Police Backend
    participant C as Cardano
    participant G as GAD Backend

    P->>C: Initiate authorized transfer
    C-->>P: Pending recipient is GAD
    P->>G: Authenticated transfer notification
    G->>C: Verify current Evidence state
    G->>G: Verify receipt and authorized records
    G->>C: Accept authorized transfer
    C-->>G: GAD becomes current custodian
    G->>P: Confirm verified acceptance
```

Transfer initiation and transfer acceptance are separate blockchain transactions.

A pending transfer does not establish that physical evidence has been received.

Each institution must apply its physical evidence handling procedures and maintain corresponding records.

Inter-institutional notifications should support retries and duplicate detection.

## 19. Confidential Information Sharing

Ordinary institutional users should receive only the records permitted by the application's access policy.

The intended architecture limits ordinary institutional application access to relevant local records and authorized transfer information.

The Oversight application requires broader authorized access to reconstruct the complete evidence history.

These are off-chain application access policies.

They do not hide publicly observable Cardano transaction relationships or datum fields.

Midnight integration is intended to provide an additional privacy-preserving verification layer.

## 20. Oversight Application Integration

The Oversight backend should support read-only verification.

Recommended capabilities include:

- Evidence NFT identity resolution.
- Current Evidence datum verification.
- Historical transaction retrieval.
- Custody sequence reconstruction.
- Supervisor Registry history verification.
- Evidence and report commitment verification.
- Authorized retrieval of off-chain records.
- Audit trail presentation.

The Oversight application should retrieve records through authenticated institutional APIs or an agreed synchronization mechanism.

It must not require institutional private keys merely to verify blockchain history.

Oversight access to confidential off-chain records must itself be authenticated, authorized, and logged.

## 21. Confirmation and Reconciliation

After submitting a transaction, persist its expected transaction ID.

When the transaction is included in a block, retrieve and verify its expected output state.

The expected state output must match:

- The expected transaction reference.
- The correct contract address.
- The expected NFT identity.
- The expected NFT quantity.
- The expected inline datum.
- The expected state version and commitments.

The provider may temporarily return stale UTxOs or omit newly created outputs.

Use bounded retries with backoff and explicit transaction-reference checks.

A backend reconciliation process should recover unfinished operations after application restarts.

## 22. Idempotency and Error Recovery

Assign a unique operation identifier to every requested blockchain action.

Repeated API requests for the same operation should resolve to the existing coordination record where appropriate.

Important recovery cases include:

### Transaction Construction Failure

Release reservations that are no longer required, provided no transaction was submitted.

### Wallet Approval Failure

Keep the operation pending or cancel it according to institutional policy.

### Explicit Ledger Rejection

Record the rejection, inspect current state and funding, and rebuild only if appropriate.

### Submission Timeout

Treat the submission outcome as uncertain.

Check the original transaction identifier and relevant blockchain state before retrying.

### Confirmed Transaction with Local Database Failure

Recover the confirmed result through reconciliation rather than submitting another transaction.

### Stale State or Consumed Input

Retrieve the latest state and funding UTxOs.

Construct a new transaction and collect new signatures if the operation remains valid.

## 23. Bigint Serialization

Cardano state versions and lovelace quantities may use bigint values.

Convert bigint values into decimal strings when serializing API responses.

```typescript
const serialized = JSON.stringify(
    datum,
    (_key, value) =>
        typeof value === "bigint"
            ? value.toString()
            : value
);
```

When loading a serialized state version, explicitly convert the decimal string back to bigint where required.

Do not use floating-point numbers for lovelace quantities.

## 24. Deployment on Hosted Infrastructure

The intended prototype architecture uses independently deployed application backends.

When deploying from the EviTrace monorepo:

- Ensure workspace dependencies are installed.
- Build the shared Blockchain SDK before compiling the integrating backend.
- Include the generated SDK runtime in the deployment.
- Preserve the required compiled contract definitions.
- Configure backend-only environment variables.
- Protect institutional signing infrastructure.
- Configure authenticated inter-application communication.

A deployment command for one application must not assume that the private shared SDK exists on the public npm registry.

Exact deployment commands depend on the application's existing hosting configuration and repository build process.

## 25. Provider Migration Considerations

The current Cardano provider factory uses Blockfrost.

The current SDK supports remote Blockfrost evaluation and local Scalus evaluation.

Changing to Scalus alone does not replace blockchain data retrieval or transaction submission infrastructure.

If Blockfrost becomes unavailable, the provider integration must be migrated and independently verified.

Do not assume another provider is a drop-in replacement without testing UTxO retrieval, protocol parameters, script evaluation, transaction submission, and confirmation behavior.

## 26. Application Integration Acceptance Checklist

- [ ] Shared deployment configuration loaded.
- [ ] Correct institution identity configured.
- [ ] Authentication and role authorization implemented.
- [ ] Wallet ownership verified.
- [ ] Actual wallet partial signing verified.
- [ ] Treasury funding available.
- [ ] Separate collateral configured.
- [ ] Persistent UTxO reservations implemented.
- [ ] Evidence commitment scheme agreed.
- [ ] Commitment openings securely stored.
- [ ] Unsigned transaction persistence implemented.
- [ ] Witness collection and verification implemented.
- [ ] Transaction submission implemented.
- [ ] Confirmation and state verification implemented.
- [ ] Idempotency and reconciliation implemented.
- [ ] Inter-institutional authentication implemented.
- [ ] Confidential information sharing policies implemented.
- [ ] Complete application-level Preprod workflow verified.

## 27. Responsibility Boundary

The shared Blockchain SDK provides blockchain transaction construction, deterministic contract configuration, datum serialization, witness verification, and transaction submission.

It does not replace application authentication, organizational authorization, secure evidence management, institutional wallet management, database transactions, persistent UTxO coordination, or inter-institutional communication.

Application-level integration must be completed and tested independently of the successful Blockchain SDK end-to-end tests.