# EviTrace Cardano Architecture

## 1. Overview

EviTrace uses Cardano as a verifiable blockchain layer for managing institutional authorization and the digital chain of custody of legal evidence.

The blockchain stores cryptographic commitments and authorized evidence state transitions rather than confidential evidence files.

Application backends remain responsible for authentication, evidence storage, institutional user management, and communication between institutions.

## 2. Application Architecture

The planned EviTrace application architecture consists of:

- Police A application.
- Police B application.
- Government Analyst Department (GAD) application.
- Oversight application.

Each application maintains its own frontend, backend, and database.

Institutional backends communicate through authenticated application interfaces and integrate with the shared Blockchain SDK.

```mermaid
flowchart TD
    PA[Police A Application]
    PB[Police B Application]
    GAD[Government Analyst Application]
    OA[Oversight Application]

    PA --> SDK[Shared Blockchain SDK]
    PB --> SDK
    GAD --> SDK
    OA --> READ[Read-only Verification]

    SDK --> PROVIDER[Blockchain Provider]
    READ --> PROVIDER

    PROVIDER --> CARDANO[Cardano Blockchain]

    CARDANO --> REG[Supervisor Registry Contracts]
    CARDANO --> EVIDENCE[Evidence Contract]
```

The verified Preprod deployment currently contains one Police institution and one GAD institution. Additional institutions must be included in the shared deployment configuration before parameterizing the Evidence contract.

## 3. Institutional Identity Model

Each participating institution has distinct operational and administrative identities.

### Administrator

Authorizes institutional Supervisor Registry initialization and supervisor replacement.

### Treasury

Provides transaction funding and collateral. The Treasury must authorize the associated institutional transactions.

Treasury ownership represents the institutional identifier in the current on-chain custody model.

### Supervisor

Provides institutional approval for evidence operations. The active supervisor is resolved from the institution's current Supervisor Registry NFT.

### Officer

Initiates authorized operational actions, including evidence registration, custody transfers, and examiner assignment where applicable.

### Examiner

Records examination report commitments after being assigned to an evidence item by an authorized GAD operation.

### Oversight User

Verifies evidence history and associated records through authorized application access.

Oversight verification does not require authority to modify evidence state.

## 4. Smart Contract Architecture

### 4.1 Supervisor Registry Contract

Each institution has an independently parameterized Supervisor Registry contract.

Its immutable parameters are:

- Administrator payment verification key hash.
- Treasury payment verification key hash.
- Unique Registry seed UTxO reference.

The Registry seed determines a unique Registry NFT identity.

The Registry datum contains:

| Field | Description |
|---|---|
| supervisor | Current authorized supervisor payment key hash |
| version | Registry state version |

Initialization creates the Registry NFT with version zero.

Supervisor replacement consumes the current Registry state and produces a continuing Registry output containing the same NFT, the replacement supervisor identity, and an incremented version.

The operation requires both Administrator and Treasury authorization.

The Registry NFT cannot be moved to an ordinary wallet through a permitted Registry update.

### 4.2 Evidence Contract

The Evidence contract is parameterized using a shared configuration of trusted institutions.

Each configured institution includes:

- Institution kind.
- Treasury payment key hash.
- Supervisor Registry policy ID.
- Supervisor Registry asset name.

The institution configuration determines the shared Evidence contract identity.

All applications participating in the same evidence custody system must use the same deployment configuration.

The Evidence contract supports registration, custody transfer, examiner assignment, and report commitment recording.

## 5. Evidence State Model

Each evidence item is represented by a unique NFT held at the Evidence contract address.

The Evidence datum contains:

| Field | Description |
|---|---|
| assetName | Unique Evidence NFT asset name |
| caseLinkCommitment | Cryptographic commitment linking evidence to a case |
| evidenceCommitment | Cryptographic commitment representing evidence integrity |
| custodian | Current institutional Treasury identity |
| assignedExaminer | Optional assigned examiner identity |
| pendingRecipient | Optional intended custody recipient |
| reportCommitment | Optional examination report commitment |
| eventCommitment | Commitment representing the latest evidence operation |
| version | Current evidence state version |

The Evidence NFT remains at the smart contract address during authorized state transitions.

Custody is represented by the datum rather than transferring the NFT directly into an institutional wallet.

## 6. Evidence Lifecycle

```mermaid
flowchart TD
    A[Register Evidence - Version 0]
    B[Initiate Transfer - Version 1]
    C[Accept Transfer - Version 2]
    D[Assign Examiner - Version 3]
    E[Record Report - Version 4]

    A --> B
    B --> C
    C --> D
    D --> E
```

This diagram represents the verified positive Preprod test scenario. It is not an exhaustive representation of every permitted state transition.

### Registration

An authorized Police institution registers evidence using a unique Treasury seed UTxO.

The transaction mints the Evidence NFT and records the initial evidence commitments.

### Transfer Initiation

The current custodian authorizes a transfer to another configured institution.

The current custodian remains unchanged while the intended recipient is recorded as pending.

### Transfer Acceptance

The intended recipient authorizes acceptance.

The custodian changes to the recipient institution, the pending recipient is cleared, and any previous examiner assignment is cleared.

### Examiner Assignment

An authorized GAD institution assigns an examiner to an evidence item under its custody.

### Report Recording

The assigned examiner, current supervisor, and institutional Treasury authorize the examination report commitment.

The original evidence and case link commitments remain preserved.

The current contract does not support replacing an existing report commitment.

## 7. Dynamic Supervisor Authorization

Evidence operations reference the current institutional Supervisor Registry UTxO.

The Registry reference input allows the Evidence validator to resolve the currently authorized supervisor without consuming or modifying the Registry NFT.

Replacing a supervisor therefore does not require changing the Evidence contract or reminting Evidence NFTs.

Transaction builders must retrieve the latest available Registry state before constructing new evidence transactions.

A transaction built against an outdated Registry state may need to be rebuilt and signed again.

## 8. Treasury Funding Model

Institutional Treasury wallets provide transaction inputs, fees, collateral, and seed UTxOs.

Operational officers and supervisors provide authorization signatures without being required to fund the transaction.

The Treasury funding model requires:

- Treasury-owned regular funding inputs.
- A separate ADA-only collateral UTxO.
- Treasury-controlled change addresses.
- Unique and available seed UTxOs for NFT initialization.

Smart Contracts restrict ordinary funding inputs and change outputs to the authorized Treasury, except for designated contract state inputs and outputs.

The SDK includes a Treasury-aware coin selector to normalize intermediate change addresses used during Mesh SDK transaction evaluation.

## 9. Multi-Party Signing Architecture

```mermaid
sequenceDiagram
    participant BE as Application Backend
    participant SDK as Blockchain SDK
    participant W as Required Wallets
    participant C as Cardano

    BE->>SDK: Construct unsigned transaction
    SDK-->>BE: Unsigned CBOR and required signers
    BE->>W: Request signatures over identical CBOR
    W-->>BE: Partial witness sets
    BE->>SDK: Merge and verify witnesses
    SDK-->>BE: Signed transaction and signature status
    BE->>SDK: Submit verified transaction
    SDK->>C: Submit transaction
    C-->>BE: Confirmed blockchain state via provider
```

The application backend must retain the original unsigned transaction body and collect partial witness sets for that exact transaction.

If the transaction body changes, all previously collected signatures become invalid for the replacement transaction.

## 10. On-Chain and Off-Chain Responsibilities

| On-chain | Off-chain |
|---|---|
| Institutional Registry identity | User account authentication |
| Current supervisor key hash | Institutional role membership |
| Evidence NFT identity | Evidence files |
| Evidence integrity commitments | Confidential case metadata |
| Institutional custody state | Physical evidence location |
| Pending transfer recipient | Transfer documentation |
| Assigned examiner identity | Examination report contents |
| Report commitment | Access control and information sharing |
| State version and event commitment | UTxO reservation and workflow coordination |

Blockchain commitments allow verification of supplied records when the corresponding commitment openings and verification procedures are available.

They do not independently establish the truth of an original evidence record or prove that a physical custody transfer occurred.

## 11. Privacy Boundaries

Cardano is a publicly observable blockchain.

Although confidential evidence files and case details remain off-chain, institutional identities, transaction relationships, asset movements, and visible datum fields may reveal information about evidence custody.

Application-level access restrictions do not hide public blockchain information.

Midnight integration is intended to provide additional privacy-preserving authorization and verification capabilities. That integration is a separate development workstream.

## 12. Operational Limitations

The prototype uses a fixed trusted institution configuration and one active supervisor per institution.

The current architecture does not implement dynamic institution enrollment, administrator rotation, Treasury rotation, Registry NFT burning, evidence cancellation, report amendments, or atomic cross-chain transactions.

Production deployments require additional operational security, key management, concurrency control, monitoring, and recovery procedures.