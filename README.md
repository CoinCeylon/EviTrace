<h1 align="center">EviTrace</h1>

<h3 align="center">
Verifiable Evidence. Protected Privacy. Accountable Institutions.
</h3>

<p align="center">
Privacy-Preserving Decentralized Legal Evidence Management Infrastructure
</p>

<p align="center">
Developed by <strong>Team Cipher</strong> for UniHack Sri Lanka 2026
</p>

<p align="center">
    <img src="https://img.shields.io/badge/UniHack-2026-orange" alt="UniHack">
    <img src="https://img.shields.io/badge/Cardano-Preprod-blue" alt="Cardano">
    <img src="https://img.shields.io/badge/Midnight-Privacy-purple" alt="Midnight">
    <img src="https://img.shields.io/badge/Aiken-Smart%20Contracts-blueviolet" alt="Aiken">
    <img src="https://img.shields.io/badge/TypeScript-SDK-3178C6" alt="TypeScript">
    <img src="https://img.shields.io/badge/Status-Prototype-green" alt="Status">
    <img src="https://img.shields.io/badge/License-Apache%202.0-green" alt="License">
</p>

---

## Table of Contents

- [Project Overview](#project-overview)
- [The Problem](#the-problem)
- [Our Solution](#our-solution)
- [Live Prototype and Judge Access](#live-prototype-and-judge-access)
- [Demonstration Video](#demonstration-video)
- [Target Audience](#target-audience)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Cardano Integration](#cardano-integration)
- [Midnight Integration](#midnight-integration)
- [Evidence Lifecycle](#evidence-lifecycle)
- [Security and Privacy](#security-and-privacy)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Project Setup](#project-setup)
- [Testing and Validation](#testing-and-validation)
- [Demonstration Workflow](#demonstration-workflow)
- [Innovation and Competitive Advantages](#innovation-and-competitive-advantages)
- [Sustainability and Long-Term Impact](#sustainability-and-long-term-impact)
- [Current Development Status](#current-development-status)
- [Current Limitations](#current-limitations)
- [Future Development](#future-development)
- [Technical Documentation](#technical-documentation)
- [Our Team](#our-team)
- [Acknowledgements](#acknowledgements)
- [License](#license)

---

## Project Overview

**EviTrace** is a blockchain-enabled legal evidence management
infrastructure designed to improve the integrity, traceability,
transparency and accountability of legal evidence throughout
its lifecycle.

Legal evidence frequently moves between independent institutions,
including police stations, forensic laboratories and oversight
authorities. Each institution maintains its own operational
records, making it difficult to independently verify the complete
history of an evidence item.

EviTrace addresses this challenge by introducing a shared,
blockchain-enabled verification infrastructure while allowing
each institution to maintain control over its own confidential
data, private databases and internal operations.

The project combines two complementary blockchain technologies:

- **Cardano** — Establishes verifiable evidence identities,
  maintains chain-of-custody records, supports evidence integrity
  verification and enforces evidence lifecycle rules through
  smart contracts.

- **Midnight** — Introduces privacy-preserving institutional
  credential verification and operation authorization through
  zero-knowledge proofs.

The current competition prototype prioritizes the implemented
and tested Cardano infrastructure.

The Midnight authorization contract and supporting infrastructure
have also been implemented, compiled and locally tested.
Public Midnight deployment remains a future integration milestone.

EviTrace demonstrates how blockchain technology can strengthen
trust between independent legal institutions without requiring
them to surrender control of their confidential information to
a centralized evidence database.

> **Verify what matters. Protect what is sensitive.**

---

## The Problem

Legal evidence plays a critical role in criminal investigations,
forensic examinations and judicial proceedings.

However, traditional evidence management systems face several
significant challenges.

### Fragmented Information

Independent institutions maintain separate records and databases,
making cross-institutional coordination, information sharing and
record verification difficult.

### Evidence Tampering

Unauthorized modifications to evidence records and forensic
reports may be difficult to detect without independently
verifiable integrity mechanisms.

### Chain-of-Custody Gaps

Evidence transfers between institutions may introduce missing
records, inconsistencies or uncertainty regarding the current
custodian of an evidence item.

### Lack of Accountability

Determining who initiated, approved or authorized a particular
evidence-related operation can be challenging when records are
maintained independently.

### Privacy and Confidentiality Concerns

Legal evidence contains sensitive information that cannot be
publicly disclosed.

Traditional transparency mechanisms may conflict with the
confidentiality requirements of investigations.

### Complex Auditing Processes

Oversight authorities may need to manually collect, compare
and verify records from multiple institutions, resulting in
time-consuming and resource-intensive investigations.

These challenges highlight the need for a shared and independently
verifiable infrastructure that improves institutional collaboration
without compromising the confidentiality of legal evidence.

---

## Our Solution

EviTrace introduces a decentralized institutional collaboration
model supported by blockchain-based verification.

Rather than replacing existing institutional systems or creating
a centralized evidence database, EviTrace allows independent
institutions to securely collaborate through a shared layer
of trust and verification.

Our solution is built around six core principles.

| Principle | Description |
|---|---|
| Institutional Independence | Each institution maintains its own application, database, users and wallet infrastructure. |
| Verifiable Evidence Identity | Each registered evidence item receives a unique blockchain-based digital identity. |
| Traceable Chain of Custody | Cardano smart contracts enforce evidence lifecycle transitions and maintain verifiable custody records. |
| Evidence Integrity | Cryptographic commitments support the detection of unauthorized modifications to evidence and forensic reports. |
| Privacy-Preserving Authorization | Midnight introduces zero-knowledge-based credential verification and institutional authorization. |
| Independent Oversight | Authorized oversight authorities can independently verify blockchain records and compare them with institutional records. |

EviTrace separates confidential information from publicly
verifiable information.

Sensitive evidence documents, forensic reports and investigation
records remain in controlled off-chain storage, while cryptographic
commitments and evidence state transitions are recorded on
the blockchain.

---

## Live Prototype and Judge Access

The EviTrace prototype consists of four independent
institutional applications.

Each application maintains its own frontend, backend and
database while communicating through authorized interfaces
and shared Cardano infrastructure.

### Application URLs

| Application | Frontend URL | Backend API URL |
|---|---|---|
| Police Station A |  https://evitrace-police-a-frontend.onrender.com | 
| Police Station B |  https://evitrace-police-b-frontend.onrender.com | 
| Government Analyst's Department | https://evitrace-gad.onrender.com/cardano-staging | 
| Oversight Authority |  https://evitrace-oversight-api.onrender.com |

### Demo Login Credentials

The following accounts are dedicated exclusively to prototype
demonstration and evaluation using synthetic investigation data.

#### Police Station A

| User Role | Username / Email | Password |
|---|---|---|
| Administrator | admin | Admin@2026 |
| Police Officer | officer | Officer@2026 |
| Supervisor | supervisor | Supervisor@2026 |
| Treasury | treasury | Treasury@2026 |

#### Police Station B

| User Role | Username / Email | Password |
|---|---|---|
| Administrator | admin | Admin@2026 |
| Police Officer | officer | Officer@2026 |
| Supervisor | supervisor | Supervisor@2026 |
| Treasury | treasury | Treasury@2026 |

#### Government Analyst's Department

| User Role | Username / Email | Password |
|---|---|---|
| Administrator | GAD-ADMIN-01 | vF97P0OKr8szKtquQB_XY1f4CVvj0kjj |
| Authorized Officer | GAD-OFFICER-01 | 2tCdT5xEGyJe1G1T1sUiW4PnZyGyppan |
| Examiner / Analyst | GAD-EXAMINER-01 | wJlHiOP2UpNCnm02ddAHHyzpKiTBeykQ |
| Supervisor | GAD-SUPERVISOR-01 | mRC3MGwuVO-fcc9V_yib0-CDu8nIxR56 |
| Treasurer | GAD-TREASURER-01 | 7M_advRElgtjKvRB5JlumcA2RMs3Sdmb |

#### Oversight Authority

| User Role | Username / Email | Password |
|---|---|---|
| Auditor | admin@evitrace.com | Evitrace$1234 |

### Important: Cardano Test Wallet Access

> Blockchain-enabled operations require access to the corresponding
> Cardano Preprod test wallets in addition to the application
> login credentials.

The application URLs and dedicated demo login credentials
are provided publicly in this repository.

However, blockchain-enabled functionalities such as evidence
registration, custody transfers, transaction authorization,
examiner assignment and forensic report commitment registration
require access to the appropriate institutional test wallets.

For security reasons, the test wallet recovery phrases are
not published in this repository.

The required test wallet recovery phrases, wallet-to-user
assignments and wallet setup instructions will be provided
separately to the **UniHack Sri Lanka 2026 organizing committee
via email in a confidential Test Wallet Access Guide**.

Judges can use these test wallets to independently evaluate
the blockchain-enabled functionalities of the EviTrace prototype.

All provided wallets are dedicated exclusively to project
development, testing and demonstration on the Cardano Preprod
testnet.

These wallets must not be used to store real financial assets.

### Wallet Setup for Judges

1. Install the compatible Cardano wallet extension specified
   in the confidential Test Wallet Access Guide.

2. Import the corresponding demonstration wallet using
   the recovery phrase provided in the guide.

3. Configure the wallet to use the Cardano Preprod testnet.

4. Verify that the imported wallet address matches the
   corresponding wallet address in the guide.

5. Open the relevant EviTrace application.

6. Log in using the corresponding demonstration account.

7. Connect the appropriate wallet.

8. Approve and sign transactions when required.

The Oversight application does not require a transaction-signing
wallet for its read-only blockchain verification operations.

### Hosted Application Availability

The institutional applications are intended to operate as
independently hosted services.

Depending on the hosting configuration, services may require
a short startup period after inactivity.

If an application does not respond immediately, allow the
service to initialize and refresh the page.

---

## Demonstration Video

The project demonstration introduces the EviTrace problem
statement, proposed solution, institutional applications
and blockchain-enabled evidence lifecycle.

### Watch EviTrace in Action

[![Watch Demonstration](https://img.shields.io/badge/Watch-EviTrace%20Demonstration-red?style=for-the-badge&logo=youtube)](https://drive.google.com/drive/folders/1_yoO3Uw0khB0VNA_yyDHikfFNX6ELj4U?usp=sharing)

**Direct video link:** https://drive.google.com/drive/folders/1_yoO3Uw0khB0VNA_yyDHikfFNX6ELj4U?usp=sharing

The demonstration is intended to cover:

- Investigation case creation.
- Evidence registration on Cardano.
- Evidence transfers between police stations.
- Evidence transfer to the Government Analyst's Department.
- Forensic examination and report registration.
- Independent chain-of-custody verification.
- Evidence and forensic report integrity verification.

---

## Target Audience

EviTrace is designed for institutions involved in the collection,
management, examination and oversight of legal evidence.

### Target Customers and Business Model

EviTrace primarily follows a **Business-to-Government (B2G)
business model**, targeting government institutions responsible
for law enforcement, forensic investigations, evidence
management and judicial oversight.

While police officers, forensic examiners and auditors are
the primary end users, the potential purchasing and
contracting organizations include:

| Potential Customer | Purpose of Adoption |
|---|---|
| Ministries of Justice | Modernization of legal evidence management and judicial infrastructure. |
| Ministries responsible for Public Security | Improvement of evidence management and accountability across law enforcement institutions. |
| National Police Departments | Standardization of evidence registration, custody tracking and institutional collaboration. |
| Government Forensic Laboratories | Secure management, authorization and verification of forensic reports. |
| Government Oversight and Regulatory Authorities | Independent auditing, accountability and detection of evidence record inconsistencies. |
| Anti-Corruption and Criminal Investigation Agencies | Improved evidence traceability and investigation integrity. |
| Government Digital Transformation Agencies | Integration of blockchain-enabled verification into existing public-sector infrastructure. |

### Initial Target Market

Sri Lanka represents the initial potential market for
EviTrace, particularly institutions such as:

- Ministry of Justice.
- Sri Lanka Police.
- Government Analyst's Department.
- Ministry responsible for Public Security.
- Government oversight and anti-corruption authorities.

Following successful institutional pilot programs, EviTrace
could be adapted for international law enforcement agencies,
forensic institutions and government justice systems.

These organizations represent potential customers rather
than confirmed customers or existing project partners.

### Revenue Model

EviTrace can generate revenue through several
government-oriented service models:

| Revenue Stream | Description |
|---|---|
| Institutional Deployment | One-time fees for configuring and deploying EviTrace within government institutions. |
| Annual Maintenance Contracts | Recurring revenue through system maintenance, updates and technical support. |
| Managed Infrastructure | Subscription-based hosting and blockchain infrastructure management where permitted. |
| System Integration | Integration with existing government evidence and case management systems. |
| Custom Development | Institution-specific features and regulatory adaptations. |
| Training and Consultancy | Training government officers, administrators and technical teams. |

Although the core project is open-source under the Apache
License 2.0, revenue can be generated through professional
deployment, managed infrastructure, customization,
maintenance and institutional support services.

### Market Entry Strategy

EviTrace proposes a phased approach to government adoption:

1. Demonstrate the technical feasibility through a
   functional prototype.

2. Establish a controlled pilot program involving selected
   police stations and forensic institutions.

3. Evaluate operational efficiency, security, usability
   and evidence verification capabilities.

4. Address institutional, legal, regulatory and
   government procurement requirements.

5. Expand deployment across additional government
   institutions.

6. Adapt the platform for international justice and
   law enforcement ecosystems.

### Value Proposition for Government Institutions

EviTrace aims to deliver measurable institutional value through:

- Reduced manual evidence verification effort.
- Improved transparency and institutional accountability.
- Reduced opportunities for undetected evidence tampering.
- More efficient cross-institutional collaboration.
- Improved forensic report integrity.
- Reduced auditing complexity and administrative overhead.
- Preservation of institutional data sovereignty.
- Gradual integration with existing government infrastructure.

The long-term commercial objective is to establish EviTrace
as a sustainable, reusable and independently verifiable
digital evidence management infrastructure for the public sector.

### Police Stations

Police institutions are responsible for collecting, registering,
managing and transferring evidence throughout investigations.

EviTrace supports:

- Investigation case management.
- Evidence registration.
- Evidence custody tracking.
- Evidence transfers between police stations.
- Forensic examination requests.
- Forensic report retrieval and verification.
- Institutional authorization workflows.

**Key Benefits:** Improved evidence traceability, integrity
and cross-institutional collaboration.

### Government Analyst's Department (GAD)

The Government Analyst's Department represents the forensic
examination institution.

EviTrace supports:

- Receiving evidence from police institutions.
- Evidence integrity verification.
- Evidence custody acceptance.
- Examiner assignment.
- Forensic examination management.
- Forensic report preparation and approval.
- Blockchain-based report commitment registration.
- Authorized forensic report sharing.

**Key Benefits:** Improved forensic report integrity,
institutional accountability and examination traceability.

### Oversight Authorities

Oversight authorities are responsible for independently
reviewing institutional activities and evidence lifecycle records.

EviTrace supports:

- Evidence monitoring.
- Current custodian verification.
- Historical custody reconstruction.
- Evidence and event commitment verification.
- Forensic report commitment verification.
- Blockchain transaction confirmation monitoring.
- Detection of inconsistent or incomplete records.
- Independent audit reporting.

**Key Benefits:** More efficient, transparent and independently
verifiable auditing.

### Wider Justice Ecosystem

EviTrace may also benefit:

- Judicial authorities.
- Criminal investigators.
- Legal professionals.
- Justice-sector administrators.
- Regulatory and accountability institutions.

By improving the reliability and traceability of legal evidence,
EviTrace aims to contribute to a more trustworthy justice ecosystem.

---

## Key Features

| Feature | Description |
|---|---|
| Digital Evidence Identity | Unique Cardano NFT-based identity for each registered evidence item. |
| Verifiable Chain of Custody | Blockchain-backed custody transitions and historical state verification. |
| Smart Contract Enforcement | Validation of authorized evidence operations and lifecycle transitions. |
| Institutional Supervisor Registries | Institution-specific on-chain supervisor authorization infrastructure. |
| Multi-Party Transaction Authorization | Required institutional signatures collected before transaction submission. |
| Evidence Integrity Verification | Cryptographic commitments used to detect modifications to registered evidence. |
| Forensic Report Verification | Blockchain commitments associated with confidential off-chain forensic reports. |
| Cross-Institutional Communication | Independent applications designed to exchange authorized records through REST APIs. |
| Institutional Data Sovereignty | Each institution maintains its own confidential records and private database. |
| Independent Blockchain Auditing | Read-only SDK for evidence history reconstruction and integrity verification. |
| Privacy-Preserving Authorization | Implemented and locally tested Midnight authorization contract using private credential membership proofs. |
| Modular Architecture | Independent applications supported by reusable blockchain integration infrastructure. |

Application-level functionality is subject to the final integration
and deployment status of the prototype.

---

## System Architecture

EviTrace follows a decentralized and modular architecture in
which independent institutional applications collaborate through
secure communication interfaces and shared blockchain infrastructure.

The prototype represents four institutional applications:

1. Police Station A.
2. Police Station B.
3. Government Analyst's Department.
4. Oversight Authority.

Each institution independently manages its own:

- Frontend application.
- Backend application.
- Private database.
- User accounts and permissions.
- Institutional records.
- Wallet infrastructure, where applicable.

### Architectural Layers

| Layer | Responsibility |
|---|---|
| Institutional Layer | Independent applications and institutional operations. |
| Communication Layer | Authorized inter-application communication through REST APIs. |
| Integration Layer | Shared blockchain SDK, transaction construction, wallet signing and verification utilities. |
| Blockchain Layer | Cardano evidence lifecycle contracts and Midnight privacy-preserving authorization infrastructure. |
| Off-Chain Storage Layer | Confidential evidence, forensic reports, commitment openings and institutional records. |

### High-Level Architecture

```mermaid
flowchart TB

    subgraph Institutions["Independent Institutional Applications"]

        PA["Police Station A<br/>Frontend | Backend | Database"]

        PB["Police Station B<br/>Frontend | Backend | Database"]

        GAD["Government Analyst's Department<br/>Frontend | Backend | Database"]

        OA["Oversight Authority<br/>Frontend | Backend | Database"]

    end

    PA <-->|Authorized Evidence Exchange| PB
    PA <-->|Evidence and Reports| GAD
    PB <-->|Evidence and Reports| GAD

    OA <-.->|Authorized Audit Records| PA
    OA <-.->|Authorized Audit Records| PB
    OA <-.->|Authorized Audit Records| GAD

    subgraph Integration["Shared Integration Infrastructure"]

        TX["Cardano Transaction SDK"]

        SIGN["Transaction Signing and Wallet Integration"]

        AUDIT["Cardano Oversight SDK"]

        PRIVACY["Midnight Authorization Infrastructure"]

    end

    PA --> TX
    PB --> TX
    GAD --> TX

    TX --> SIGN

    OA --> AUDIT

    PA -.-> PRIVACY
    PB -.-> PRIVACY
    GAD -.-> PRIVACY

    subgraph Cardano["Cardano Preprod"]

        REG["Institutional Supervisor Registries"]

        EVIDENCE["Evidence NFT and Lifecycle Contract"]

        STATE["Verifiable Evidence State"]

        REG --> EVIDENCE
        EVIDENCE --> STATE

    end

    subgraph Midnight["Midnight Privacy Layer - Local Validation"]

        CREDENTIAL["Private Credential Registry"]

        ZKP["Zero-Knowledge Authorization"]

        CREDENTIAL --> ZKP

    end

    SIGN --> Cardano
    AUDIT --> Cardano

    PRIVACY -.-> Midnight

    classDef institution fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef integration fill:#ecfdf5,stroke:#059669,color:#064e3b
    classDef cardano fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    classDef midnight fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95

    class PA,PB,GAD,OA institution
    class TX,SIGN,AUDIT,PRIVACY integration
    class REG,EVIDENCE,STATE cardano
    class CREDENTIAL,ZKP midnight
```

*EviTrace system architecture. Shared SDKs are embedded within
institutional applications rather than operated as a centralized
blockchain service. Dashed Midnight integration paths represent
the implemented but not publicly deployed privacy layer.*

### Inter-Application Communication

Institutional applications are designed to communicate through
authenticated backend-to-backend REST APIs over HTTPS.

This allows applications deployed on different servers or
hosting accounts to communicate without sharing a database.

The communication layer is designed to support:

- Evidence transfer notifications.
- Evidence information exchange.
- Custody acknowledgements.
- Authorized commitment openings.
- Institutional event records.
- Forensic report sharing.
- Authorized audit records.

Cardano provides the authoritative record of confirmed on-chain
evidence custody and state transitions.

An application-level transfer notification does not independently
establish a change in blockchain custody.

The receiving institution must complete the appropriate
Cardano acceptance transaction.

---

## Cardano Integration

Cardano serves as the primary blockchain infrastructure
of the EviTrace competition prototype.

The Cardano implementation uses:

- Aiken smart contracts.
- Plutus V3 validators.
- Cardano's Extended UTxO model.
- Evidence NFTs.
- Institution-specific authorization registries.
- Cryptographic commitments.
- Multi-party transaction authorization.
- Independent on-chain auditing.

### Why Cardano?

Cardano provides a programmable and independently verifiable
infrastructure for enforcing evidence lifecycle rules.

Its Extended UTxO model enables evidence states to be represented
through transaction outputs, allowing confirmed state transitions
to be traced and verified.

EviTrace uses Cardano to answer:

> Is the evidence record consistent with its registered identity,
> authorized state transitions and verified history?

### Smart Contract Infrastructure

| Component | Responsibility |
|---|---|
| Institutional Supervisor Registry | Maintains institution-specific supervisor authorization state. |
| Registry Minting Logic | Establishes unique institutional registry assets using configured seed UTxOs. |
| Evidence NFT Minting Logic | Creates unique digital identities for registered evidence items. |
| Evidence Lifecycle Validator | Enforces authorized custody transfers, examiner assignment and report commitment registration. |

The Cardano contracts are implemented using Aiken and
compiled into Plutus V3 scripts.

### Institutional Deployment Model

The final prototype configuration represents three
transaction-producing institutions:

- Police Station A.
- Police Station B.
- Government Analyst's Department.

Each institution has its own:

- Administrator identity.
- Treasury identity.
- Registry seed UTxO.
- Supervisor registry.
- Operational actors.
- Transaction signing responsibilities.

The Oversight application uses the same public deployment
configuration for independent read-only verification.

### Shared Deployment Configuration

All four applications are intended to use one common
Cardano deployment configuration.

The configuration contains:

- Network information.
- Institution identifiers.
- Administrator payment key hashes.
- Treasury payment key hashes.
- Registry seed references.
- Parameterized registry contracts.
- Shared evidence contract information.
- Policy IDs and script addresses.

The configuration contains public deployment information
and does not require institutional private keys or wallet
recovery phrases.

A common three-institution configuration has been generated
for the final prototype.

#### Prototype Network

| Property | Value |
|---|---|
| Network | Cardano Preprod |
| Network ID | 0 |
| Script Version | Plutus V3 |
| Contract Language | Aiken |
| Blockchain Provider | Blockfrost |
| Institution IDs | `police-a`, `police-b`, `gad` |

#### Common Evidence Policy ID

```text
74f27fda9513c4f710d348f43794d9131596236da1a2d99f3d02c055
```

#### Common Evidence Script Address

```text
addr_test1wp60yl76j5fufacs6dy0gdu5myf3t93rdks69kvl85pvq4gqannlr
```

These values correspond to the generated three-institution
prototype configuration.

Generating the configuration, initializing institutional
registries and validating the integrated applications are
separate deployment steps.

### Cardano Transaction SDK

The shared Cardano SDK is maintained within:

```text
packages/blockchain-sdk/
```

Package name:

```text
@evitrace/blockchain-sdk
```

The SDK provides reusable functionality for:

- Blockchain provider configuration.
- Contract parameterization.
- Deployment configuration generation.
- Institutional registry initialization.
- Supervisor registry updates.
- Evidence NFT registration.
- Evidence transfer initiation.
- Evidence transfer acceptance.
- Examiner assignment.
- Forensic report commitment registration.
- Transaction construction.
- Required signer identification.
- Partial transaction witness collection.
- Witness merging and signature verification.
- Signed transaction submission.
- Evidence state retrieval.
- Independent evidence auditing.

The SDK is designed to remain independent of institutional
private keys.

Each institution is responsible for managing its own wallets,
funding UTxOs, collateral and transaction signatures.

### Transaction Authorization

Sensitive blockchain operations require signatures from
the appropriate institutional actors.

| Operation | Required Authorization |
|---|---|
| Initialize Supervisor Registry | Administrator and Treasury |
| Update Supervisor Registry | Administrator and Treasury |
| Register Evidence | Officer, Supervisor and Treasury |
| Initiate Evidence Transfer | Current Institution's Officer, Supervisor and Treasury |
| Accept Evidence Transfer | Receiving Institution's Officer, Supervisor and Treasury |
| Assign Examiner | Authorized GAD Officer, Supervisor and Treasury |
| Record Forensic Report | Assigned Examiner, Supervisor and Treasury |

The SDK prepares transactions and identifies the required signers.

Institutional wallets provide the necessary transaction witnesses,
which are collected and verified before submission.

```mermaid
flowchart LR

    A["Prepare Transaction"] --> B["Identify Required Signers"]

    B --> C["Collect Partial Witnesses"]

    C --> D["Merge and Verify Signatures"]

    D --> E["Submit Transaction"]

    E --> F["Confirm On-Chain State"]

    F --> G["Reconcile Institutional Records"]
```

### Cardano Oversight SDK

EviTrace includes a dedicated read-only blockchain auditing
interface.

The Oversight SDK allows authorized applications to independently
retrieve and verify evidence information without requiring
transaction-signing privileges.

The audit client provides the following functions:

| Function | Responsibility |
|---|---|
| `getEvidence()` | Retrieve the current evidence state. |
| `getCurrentCustodian()` | Retrieve the confirmed current custodian. |
| `getPendingTransfer()` | Retrieve pending transfer information. |
| `getInstitutionRegistry()` | Retrieve an institutional registry. |
| `getCurrentSupervisor()` | Retrieve the current registered supervisor. |
| `getTransactionStatus()` | Retrieve transaction confirmation information. |
| `getEvidenceHistory()` | Reconstruct observed evidence state transitions. |
| `getCustodyHistory()` | Retrieve historical custody information. |
| `verifyEvidenceIntegrity()` | Compare an expected evidence commitment with the on-chain commitment. |
| `verifyEventCommitment()` | Verify a historical event commitment. |
| `verifyReportCommitment()` | Compare an expected report commitment with the on-chain commitment. |
| `auditEvidence()` | Perform a consolidated blockchain evidence audit. |

The audit client distinguishes between:

- `VERIFIED`
- `INCONSISTENT`
- `INCOMPLETE`
- `UNABLE_TO_VERIFY`

This prevents unavailable blockchain provider data from
automatically being treated as evidence tampering.

Detailed documentation:

[Cardano Oversight SDK Integration Guide](packages/blockchain-sdk/docs/oversight-integration.md)

---

## Midnight Integration

Midnight represents the additional privacy-preserving
authorization layer of the proposed EviTrace architecture.

Legal evidence management involves sensitive institutional
identities, credentials and authorization information.

While Cardano provides independently verifiable evidence records,
public blockchain transactions may expose institutional
relationships and transaction metadata.

Midnight introduces zero-knowledge-based authorization as
a complementary mechanism.

### Proposed Privacy-Preserving Capabilities

The Midnight layer is designed to support:

- Private institutional credential verification.
- Proof of membership in an authorized credential registry.
- Role-based authorization.
- Authorization of evidence-related operations.
- Private verification of initiation and approval actions.
- Reduced disclosure of sensitive actor information.
- Prevention of authorization proof replay.

### Implemented Midnight Infrastructure

The Midnight implementation is maintained within:

```text
blockchain/midnight/
```

The implemented components include:

- Compact private authorization contract.
- Private institutional credential representation.
- Merkle-tree-based credential registry.
- Credential membership verification.
- Private authorization witnesses.
- Operation-specific authorization rules.
- Initiation and approval authorization mechanisms.
- Credential registry administration.
- Proof provider configuration.
- Wallet integration adapters.
- Contract deployment utilities.
- Local contract and SDK tests.

### Midnight Authorization Model

```mermaid
flowchart LR

    A["Authorized Institutional Actor"] --> B["Private Credential"]

    B --> C["Private Membership Witness"]

    D["Public Credential Registry Root"] --> E["Midnight Authorization Contract"]

    C --> E

    E --> F["Validate Membership and Role"]

    F --> G["Verify Operation Authorization"]

    G --> H["Authorization Result"]
```

The objective is to verify whether an operation satisfies
authorization requirements without unnecessarily revealing
the underlying private credential information.

### Midnight Development Status

The Midnight authorization smart contract and supporting
infrastructure have been:

- Implemented.
- Compiled.
- Locally tested.
- Merged into the project repository.

A total of **38 local Midnight tests passed** during development.

However, public deployment encountered unresolved issues involving:

- Changes to Midnight network infrastructure.
- RPC and indexer connectivity.
- Provider access requirements.
- Wallet transaction balancing and integration.

To maintain a reliable competition submission, the current
prototype prioritizes Cardano-based evidence operations.

Midnight remains part of the project's proposed architecture
and implemented technical foundation, but is not a mandatory
runtime dependency of the current Cardano-based prototype.

**Public Midnight contract deployment and end-to-end network
proof verification have not yet been completed.**

### Why Combine Cardano and Midnight?

| Cardano | Midnight |
|---|---|
| Evidence identity | Private credential verification |
| Verifiable chain of custody | Privacy-preserving authorization |
| Evidence state transitions | Private membership proofs |
| Evidence and report commitments | Operation-specific authorization proofs |
| Public blockchain verification | Reduced disclosure of authorization credentials |

Cardano answers:

> Is the evidence record consistent with its verified history?

Midnight is intended to answer:

> Can the authorization of an operation be verified without
> unnecessarily revealing private credential information?

The combination represents EviTrace's long-term
dual-blockchain architecture.

---

## Evidence Lifecycle

EviTrace models the movement of legal evidence between
independent institutions.

### Evidence Lifecycle Diagram

```mermaid
flowchart TD

    A["Police A Creates Investigation Case"]

    B["Register Evidence NFT"]

    C["Police A Holds Custody"]

    D["Initiate Transfer to Police B"]

    E["Police B Verifies and Accepts Evidence"]

    F["Police B Holds Custody"]

    G["Initiate Transfer to GAD"]

    H["GAD Verifies and Accepts Evidence"]

    I["GAD Holds Custody"]

    J["Assign Authorized Examiner"]

    K["Perform Forensic Examination"]

    L["Generate and Approve Report"]

    M["Register Report Commitment on Cardano"]

    N["Share Authorized Report"]

    O["Independent Oversight Verification"]

    A --> B --> C --> D --> E --> F
    F --> G --> H --> I --> J --> K --> L --> M --> N

    B -.-> O
    E -.-> O
    H -.-> O
    M -.-> O
```

### Evidence Registration

An evidence item is registered within the originating
police institution.

The original confidential evidence remains off-chain.

Cryptographic commitments are generated and associated
with a unique blockchain evidence asset.

### Evidence Transfer

Evidence custody transfers follow a two-stage process:

1. The current institution initiates the transfer.
2. The receiving institution accepts the transfer.

The initiation transaction establishes the pending recipient.

The acceptance transaction changes the confirmed custodian
after the required authorization conditions are satisfied.

### Forensic Examination

After the Government Analyst's Department accepts evidence
custody, an authorized examiner can be assigned.

The forensic report remains in controlled off-chain storage,
while its cryptographic commitment is recorded on Cardano.

### Independent Verification

The Oversight application can retrieve the blockchain
evidence history and compare it with authorized institutional
records.

This allows inconsistencies, missing records and modified
evidence commitments to be identified independently.

---

## Security and Privacy

Security and privacy are fundamental design considerations
of EviTrace.

### On-Chain and Off-Chain Data Separation

| On-Chain Data | Off-Chain Data |
|---|---|
| Evidence NFT identity | Original evidence files |
| Evidence commitment | Investigation case details |
| Case-link commitment | Personal and confidential information |
| Current custody state | Detailed institutional records |
| Pending transfer state | Commitment openings and salts |
| Event commitments | Full event descriptions |
| Report commitment | Original forensic reports |
| Institutional authorization references | Private user credentials |

The blockchain is not used as a storage platform for
confidential evidence documents.

Instead, it provides a shared verification layer for
evidence identities, state transitions and cryptographic
commitments.

### Cryptographic Commitments

The Police backend integration includes canonical,
domain-separated, salted SHA-256 commitments.

The reported commitment domains include:

```text
evitrace:evidence:v1
evitrace:case-link:v1
evitrace:event:v1
```

Commitment openings are retained off-chain.

Participating applications must use an agreed commitment
specification so that authorized recipients can independently
reconstruct and verify existing commitments.

```mermaid
flowchart LR

    A["Original Evidence or Record"] --> C["Canonical Encoding"]

    B["Random Salt"] --> C

    C --> D["Domain-Separated SHA-256"]

    D --> E["Cryptographic Commitment"]

    E --> F["Cardano Blockchain"]

    C -.-> G["Authorized Off-Chain Opening"]
```

### Evidence Tampering Detection

If a registered evidence file or forensic report is modified,
its reconstructed commitment should no longer match the
original registered commitment.

```mermaid
flowchart TD

    A["Retrieve Authorized Evidence"] --> B["Retrieve Original Opening"]

    B --> C["Recalculate Expected Commitment"]

    D["Registered On-Chain Commitment"] --> E{"Commitments Match?"}

    C --> E

    E -->|Yes| F["Integrity Verification Passed"]

    E -->|No| G["Integrity Verification Failed"]
```

Commitment verification establishes consistency with the
previously registered data.

It does not independently establish the authenticity of
physical evidence or the factual correctness of its contents.

### Institutional Wallet Security

Each institution independently manages its own wallet
infrastructure.

The shared blockchain SDK does not require institutions
to expose their private keys or recovery phrases.

Transaction construction and transaction signing are
separate operations.

The dedicated test wallet recovery phrases provided for
judging are restricted to the confidential competition
access guide.

### Application Security

The application architecture incorporates or requires:

- Role-based access control.
- Institutional access authorization.
- HTTPS communication.
- Backend-to-backend authentication.
- Request validation.
- Transaction witness verification.
- Duplicate operation prevention.
- Secure handling of confidential records.
- On-chain and off-chain state reconciliation.

Production-level security validation remains necessary
before handling real legal evidence.

---

## Technology Stack

### Blockchain and Cryptography

| Technology | Purpose |
|---|---|
| Cardano | Evidence identities, custody records and smart contract enforcement |
| Aiken | Cardano smart contract development |
| Plutus V3 | Cardano validator execution |
| Midnight | Privacy-preserving authorization infrastructure |
| Compact | Midnight smart contract development |
| Zero-Knowledge Proofs | Private credential membership and authorization verification |
| SHA-256 | Cryptographic commitment generation |
| Merkle Trees | Private credential membership verification |
| Cardano CIP-30 | Browser wallet transaction signing interface |

### Development Infrastructure

| Technology | Purpose |
|---|---|
| TypeScript | Shared blockchain SDK development |
| JavaScript | Application and integration development |
| Node.js | Backend and SDK runtime |
| npm Workspaces | Monorepo package management |
| Mesh SDK | Cardano blockchain interaction |
| Blockfrost | Cardano Preprod data access and transaction services |
| Midnight SDKs | Midnight contract and provider integration |
| 1AM Wallet | Wallet integration and development testing |
| Docker | Local Midnight proof server infrastructure |
| REST APIs | Inter-application communication |
| Render | Institutional application hosting |
| Git and GitHub | Version control and collaborative development |

Application-specific frontend frameworks, database technologies
and dependencies are defined within the corresponding
application source directories and package manifests.

---

## Repository Structure

The project follows a monorepo architecture containing
institutional applications and shared blockchain infrastructure.

```text
EviTrace/
│
├── apps/
│   ├── police-a/
│   ├── police-b/
│   ├── gad/
│   └── oversight/
│
├── blockchain/
│   ├── cardano/
│   │   ├── validators/
│   │   ├── aiken.toml
│   │   └── plutus.json
│   │
│   └── midnight/
│       ├── contracts/
│       ├── src/
│       ├── tests/
│       └── deployments/
│
├── packages/
│   ├── blockchain-sdk/
│   │   ├── src/
│   │   ├── tests/
│   │   ├── scripts/
│   │   └── docs/
│   │
│   └── wallet-sdk/
│
├── package.json
├── package-lock.json
├── tsconfig.base.json
├── README.md
└── LICENSE
```

The institutional applications are maintained independently,
while reusable blockchain functionality is provided through
shared workspace packages.

Additional application-specific files and directories are
available within the repository.

---

## Project Setup

Judges can evaluate EviTrace through either the hosted
prototype or a local development environment.

### Option 1 — Hosted Prototype

This is the recommended option for competition evaluation.

1. Open the application URLs provided in the
   [Live Prototype](#live-prototype-and-judge-access) section.

2. Log in using the provided demonstration accounts.

3. Obtain the confidential Test Wallet Access Guide
   from the organizing committee.

4. Import the corresponding Cardano Preprod test wallets.

5. Follow the [Demonstration Workflow](#demonstration-workflow).

This option avoids the need to manually configure the
institutional databases and blockchain development environments.

### Option 2 — Local Development Setup

#### Prerequisites

The blockchain development environment was prepared using:

- Git.
- Node.js 22.x.
- npm 10.x.
- Aiken v1.1.24.
- A compatible Cardano browser wallet.
- A valid Cardano Preprod blockchain provider configuration.
- Application-specific database services.
- Docker, if running the Midnight proof server.

For Midnight development:

- Compact CLI.
- Compact compiler compatible with the pinned project dependencies.

Linux or WSL2 Ubuntu is recommended for blockchain
development and smart contract compilation.

#### Step 1 — Clone the Repository

```bash
git clone https://github.com/CoinCeylon/EviTrace.git
cd EviTrace
```

#### Step 2 — Install Dependencies

Verify the installed Node.js and npm versions.

```bash
node --version
npm --version
```

Install the workspace dependencies from the repository root.

```bash
npm ci
```

If the lockfile is incompatible with the local npm version,
use the documented project development environment.

For local development, dependencies may alternatively
be installed using:

```bash
npm install
```

Do not unnecessarily upgrade blockchain SDK dependencies,
as compatibility between blockchain libraries is important.

#### Step 3 — Build the Cardano Blockchain SDK

From the repository root:

```bash
npm run typecheck -w @evitrace/blockchain-sdk
npm run build -w @evitrace/blockchain-sdk
```

This prepares the shared Cardano blockchain SDK for
institutional application integration.

#### Step 4 — Configure Cardano Preprod

A valid Cardano Preprod provider configuration is required
for blockchain connectivity.

The prototype uses Blockfrost for Cardano Preprod access.

Typical blockchain-related configuration includes:

```env
BLOCKFROST_PROJECT_ID=your_preprod_project_id
CARDANO_TREASURY_ADDRESS=your_institution_treasury_address
```

The treasury address and signing configuration must be
specific to the institution.

The exact environment variable names and additional
requirements are defined within each application.

Never publish provider API keys, database credentials,
private keys or wallet recovery phrases.

#### Step 5 — Configure the Common Cardano Deployment

All institutional applications must use the same
three-institution `cardano-deployment.json` configuration.

The configuration must include:

- Police Station A.
- Police Station B.
- Government Analyst's Department.

For the existing demonstration deployment, use the shared
configuration provided with the project.

Locate available deployment configuration files using:

```bash
find . -name "cardano-deployment.json" \
    -not -path "*/node_modules/*"
```

A new independent deployment requires:

1. Administrator wallets for the participating institutions.
2. Treasury wallets for the participating institutions.
3. Registry seed UTxOs.
4. Funding and collateral UTxOs.
5. A generated common deployment configuration.
6. Initialized institutional supervisor registries.

Use the existing SDK function:

```typescript
createCardanoDeploymentConfig()
```

For complete deployment instructions, refer to:

[Cardano Deployment Guide](packages/blockchain-sdk/docs/deployment-guide.md)

> Do not recreate the institutional registries when connecting
> to an existing initialized deployment.

A new deployment configuration may produce different script
addresses and policy IDs.

#### Step 6 — Configure Institutional Applications

Each institutional application requires its own local
application configuration.

Application-specific settings may include:

- Database connection information.
- Authentication configuration.
- Frontend and backend URLs.
- Blockchain provider configuration.
- Common deployment configuration path.
- Institutional wallet configuration.
- Other institutional backend API URLs.
- Inter-application authentication credentials.

The Police applications use the following verified
backend workspace package names:

```text
@evitrace/police-a-backend
@evitrace/police-b-backend
```

Build the Police backends using:

```bash
npm run build -w @evitrace/police-a-backend
npm run build -w @evitrace/police-b-backend
```

List available workspace scripts using:

```bash
npm run --workspaces
```

Inspect the available application package manifests using:

```bash
find apps -name "package.json" \
    -not -path "*/node_modules/*"
```

Use the startup commands and environment configuration
specified by each application developer.

##### Police Station A

```text
Application directory: apps/police-a/
```

Application setup instructions:

<!-- ADD VERIFIED POLICE A SETUP COMMANDS AND DOCUMENTATION LINK -->

##### Police Station B

```text
Application directory: apps/police-b/
```

Application setup instructions:

<!-- ADD VERIFIED POLICE B SETUP COMMANDS AND DOCUMENTATION LINK -->

##### Government Analyst's Department

```text
Application directory: apps/gad/
```

Application setup instructions:

<!-- ADD VERIFIED GAD SETUP COMMANDS AND DOCUMENTATION LINK -->

##### Oversight Authority

```text
Application directory: apps/oversight/
```

Application setup instructions:

<!-- ADD VERIFIED OVERSIGHT SETUP COMMANDS AND DOCUMENTATION LINK -->

The individual applications may use different database
technologies, environment variables and startup scripts.

Their respective package manifests and setup documentation
should be followed rather than assuming one common
application startup command.

#### Step 7 — Configure Inter-Application Communication

The institutional backends must be configured with the
appropriate API base URLs.

Example environment variable conventions:

```env
POLICE_A_API_URL=http://localhost:ADD_PORT
POLICE_B_API_URL=http://localhost:ADD_PORT
GAD_API_URL=http://localhost:ADD_PORT
OVERSIGHT_API_URL=http://localhost:ADD_PORT
```

These are illustrative names.

Use the exact variables implemented by the corresponding
application backend.

The application APIs must follow compatible request formats,
authentication requirements and commitment verification
standards.

#### Step 8 — Verify the Environment

Before testing the complete evidence lifecycle:

- Confirm that all application databases are accessible.
- Confirm that all application backends are running.
- Confirm that the frontends can communicate with their backends.
- Confirm that the common deployment configuration is loaded.
- Confirm that Cardano Preprod connectivity is available.
- Confirm that the required supervisor registries exist.
- Confirm that institutional wallets contain sufficient test ADA.
- Confirm that inter-application communication is working.

---

## Testing and Validation

EviTrace follows a modular validation approach that separates:

- Smart contract testing.
- Blockchain SDK testing.
- Live blockchain transaction validation.
- Independent blockchain auditing.
- Application-level integration testing.

### Cardano Smart Contract Testing

The Cardano smart contracts have been tested using Aiken.

Run the smart contract tests:

```bash
cd blockchain/cardano
aiken check
```

Compile the contracts:

```bash
aiken build
```

Return to the repository root:

```bash
cd ../..
```

A total of **181 Aiken smart contract tests passed**
during development.

The validation covers evidence lifecycle rules, institutional
authorization requirements, registry operations and
invalid state transition rejection.

### Cardano SDK Testing

Build and type-check the blockchain SDK:

```bash
npm run typecheck -w @evitrace/blockchain-sdk
npm run build -w @evitrace/blockchain-sdk
```

Run the SDK test script defined in its package manifest.

Available scripts can be inspected with:

```bash
npm run -w @evitrace/blockchain-sdk
```

A total of **221 SDK test cases passed across development
test runs**, including:

- 179 original Cardano SDK tests.
- 42 additional Oversight and query tests.

### Live Cardano Preprod Validation

The Cardano infrastructure has been validated using actual
transactions on the Cardano Preprod testnet.

The previous development test deployment included:

- Police Station A.
- Government Analyst's Department.

The validated workflow included:

- Institutional registry operations.
- Evidence NFT registration.
- Transfer initiation.
- Transfer acceptance.
- Examiner assignment.
- Forensic report commitment registration.

The development validation included eight successful
live transaction operations.

#### Historical Test Evidence

The following evidence asset was used during blockchain
SDK validation.

**Policy ID**

```text
7785f34165dd42538bc81796dd6c8c61276099a528a7a260a076402a
```

**Asset Name**

```text
3a5ed8fe1acc66a81df6b9548ca6e15b528170f56bd96d86d146339a74ef7d95
```

#### Example Verified Transaction History

| Operation | Cardano Preprod Transaction |
|---|---|
| Register Evidence | [View Transaction](https://preprod.cardanoscan.io/transaction/b9e9a95f4c68051aa6245ac7e4b83ad3154ef621e2a60c0a690fb6d4de2dd8ca) |
| Initiate Transfer | [View Transaction](https://preprod.cardanoscan.io/transaction/e7ce51a977ccb2235cc3a898322e98102b8c046bf529d4adbb397752ea463a4e) |
| Accept Transfer | [View Transaction](https://preprod.cardanoscan.io/transaction/9bf3983a479216d89bccc4a6cadb509106af16e700b65d3f73660f5a0432f0bf) |
| Assign Examiner | [View Transaction](https://preprod.cardanoscan.io/transaction/935efc8eed658cdfd209c91f9965a3cfe053bf70580e33d388c1608cfdb21cf0) |
| Record Report | [View Transaction](https://preprod.cardanoscan.io/transaction/b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d7d1) |

These transactions belong to the earlier two-institution
SDK validation deployment.

They must not be confused with evidence assets generated
under the final three-institution prototype configuration.

### Oversight SDK Validation

The Oversight SDK was independently validated against the
historical Cardano Preprod evidence lifecycle.

Validation results included:

- 13 successful live Oversight validation checks.
- 9 successful consolidated audit sub-checks.
- Successful custody history reconstruction.
- Successful evidence commitment verification.
- Successful event commitment verification.
- Successful forensic report commitment verification.
- Rejection of a deliberately modified commitment.

The consolidated audit result was:

```text
VERIFIED
```

The development validation script is located at:

```text
packages/blockchain-sdk/scripts/verify-preprod-oversight.mjs
```

The historical test script requires its original test
environment configuration.

It is not intended to require judges to possess the
original development wallet recovery phrases.

For independent integration instructions, refer to the
[Oversight Integration Guide](packages/blockchain-sdk/docs/oversight-integration.md).

### Midnight Local Testing

The Midnight contract can be compiled from the repository root.

```bash
npm run compile:contract -w @evitrace/midnight
```

Generated contract artifacts are required for the Midnight
TypeScript build and local testing.

Run the Midnight type-checking and build processes:

```bash
npm run typecheck -w @evitrace/midnight
npm run build -w @evitrace/midnight
```

Run local tests:

```bash
npm run test -w @evitrace/midnight
```

A total of **38 local Midnight tests passed**
during development.

The tests cover:

- Private credential representation.
- Credential commitment generation.
- Merkle-tree-based membership.
- Registry administration.
- Role-based authorization.
- Operation-specific authorization.
- Replay prevention.

### Optional Midnight Proof Server

The Midnight proof server can be started locally using Docker:

```bash
docker run --rm \
    --name evitrace-midnight-proof-server \
    -p 127.0.0.1:6300:6300 \
    midnightntwrk/proof-server:9.0.2
```

This component is not required to run the Cardano-based
competition prototype.

A running proof server does not independently establish
successful Midnight public deployment.

### Validation Summary

| Validation Category | Successful Results |
|---|---:|
| Aiken Smart Contract Tests | 181 |
| Original Cardano SDK Tests | 179 |
| Additional Oversight and Query Tests | 42 |
| Live Cardano Preprod Transaction Operations | 8 |
| Earlier Live Read Verification Checks | 3 |
| Live Oversight Verification Checks | 13 |
| Midnight Local Tests | 38 |

These results were obtained across separate development
test runs and validation activities.

They include different categories of validation and
should not be interpreted as one combined unit test suite.

The final four-application integration must be evaluated
separately from the blockchain SDK validation.

---

## Demonstration Workflow

The intended demonstration follows a fictional investigation
across the participating institutions.

All demonstration records must use synthetic evidence and
fictional investigation information.

### Stage 1 — Police Station A

1. Log in as a Police A officer.
2. Connect the corresponding Cardano Preprod test wallet.
3. Create a fictional investigation case.
4. Register an evidence item.
5. Generate the required cryptographic commitments.
6. Collect the required institutional transaction signatures.
7. Submit the evidence registration transaction.
8. Verify the resulting Evidence NFT and transaction reference.

### Stage 2 — Police A to Police B

1. Select the registered evidence item.
2. Initiate a transfer to Police B.
3. Collect the required institutional signatures.
4. Submit and confirm the transfer initiation transaction.
5. Open the Police B application.
6. Retrieve the incoming evidence transfer.
7. Verify the evidence information.
8. Accept custody using the required Police B authorization.
9. Verify the updated blockchain custody state.

### Stage 3 — Police B to GAD

1. Select the received evidence in Police B.
2. Initiate a transfer to GAD for forensic examination.
3. Authorize and confirm the transfer initiation.
4. Open the GAD application.
5. Retrieve and verify the incoming evidence.
6. Accept the evidence custody.
7. Verify the confirmed GAD custody state.

### Stage 4 — Forensic Examination

1. Assign an authorized examiner.
2. Perform a simulated forensic examination.
3. Prepare a fictional forensic report.
4. Complete the required institutional authorization.
5. Generate the forensic report commitment.
6. Record the report commitment on Cardano.
7. Provide authorized access to the relevant police institution.

### Stage 5 — Independent Oversight

1. Open the Oversight application.
2. Log in using the demonstration auditor account.
3. Search for the registered evidence item.
4. Retrieve the current blockchain custody state.
5. Review historical custody transfers.
6. Retrieve relevant institutional records.
7. Verify evidence and event commitments.
8. Verify the forensic report commitment.
9. Review the consolidated audit result.

### Stage 6 — Tampering Detection

1. Create a separate modified copy of the demonstration
   evidence file or forensic report.

2. Reconstruct its expected commitment using the original
   commitment opening.

3. Compare the reconstructed commitment with the registered
   blockchain commitment.

4. Observe the verification failure.

Do not modify or delete the original demonstration evidence
when conducting this test.

The demonstration illustrates how EviTrace can identify
inconsistencies between registered blockchain commitments
and subsequently presented institutional records.

---

## Innovation and Competitive Advantages

EviTrace introduces a combination of technological and
architectural innovations specifically designed for legal
evidence management.

### 1. Evidence Identity Instead of Blockchain File Storage

Rather than uploading sensitive evidence directly to a
blockchain, EviTrace assigns each evidence item a unique
digital identity and records cryptographic commitments.

This reduces unnecessary on-chain storage while preserving
the ability to independently verify evidence integrity.

### 2. Smart Contract-Enforced Chain of Custody

Evidence lifecycle transitions are governed by programmable
authorization and state transition rules.

Evidence custody is not changed solely through a database update.

The corresponding authorized blockchain transaction must
satisfy the implemented contract requirements.

### 3. Independent Institutional Infrastructure

EviTrace does not require every participating institution
to operate within a single centralized application.

Each institution retains control over its own operational
environment, confidential records and wallets.

Shared blockchain infrastructure enables independent verification
without requiring shared institutional databases.

### 4. Multi-Party Institutional Authorization

Sensitive evidence operations require appropriate
institutional transaction signatures.

This reduces dependence on a single operational actor and
supports institutional accountability.

### 5. Independent Oversight Infrastructure

The dedicated Oversight SDK enables evidence state retrieval,
historical reconstruction and commitment verification
without requiring transaction-signing privileges.

Oversight can compare institutional claims against
independently retrieved blockchain records.

### 6. Privacy-Preserving Authorization Architecture

The Midnight implementation introduces a foundation for
verifying private institutional credentials and operation
authorization using zero-knowledge-based mechanisms.

This extends the long-term architecture beyond public
blockchain transparency.

### 7. Reusable Blockchain Integration SDK

Institutional application developers do not need to independently
implement the complete blockchain transaction infrastructure.

The shared SDK provides reusable functionality for contract
parameterization, transaction construction, signing, submission
and independent verification.

---

## Sustainability and Long-Term Impact

EviTrace is designed as a modular infrastructure that can
be extended beyond the competition prototype.

Its sustainability is considered across technical, economic,
institutional, environmental and social dimensions.

### Technical Sustainability

The monorepo architecture separates institutional applications
from shared blockchain infrastructure.

This enables:

- Independent application development.
- Reusable blockchain integration components.
- Automated contract and SDK validation.
- Easier maintenance.
- Modular infrastructure upgrades.
- Reduced duplication of blockchain implementation logic.

The shared SDK allows multiple institutional applications
to use a consistent blockchain integration standard.

### Economic Sustainability

EviTrace avoids storing large evidence documents and
forensic reports directly on-chain.

Only relevant cryptographic commitments, evidence identities
and state transitions are recorded on the blockchain.

This approach is intended to reduce:

- Unnecessary blockchain storage requirements.
- Transaction data overhead.
- Duplicated infrastructure development.
- Manual record verification effort.
- Administrative auditing overhead.

A potential long-term funding model could involve:

- Institutional integration services.
- Deployment and maintenance support.
- Government or justice-sector modernization projects.
- Technical support and training.
- Enterprise infrastructure services.

Actual deployment costs and operational savings must be
evaluated through institutional pilot programs.

### Institutional Sustainability

EviTrace is designed to complement existing institutional
systems rather than requiring their immediate replacement.

Independent institutions can retain their own operational
processes and confidential databases while adopting a shared
verification infrastructure.

This supports gradual implementation and reduces the need
for a single organization to control the entire evidence
management ecosystem.

### Environmental Sustainability

Cardano's proof-of-stake consensus model avoids the
energy-intensive competitive mining process associated
with proof-of-work systems.

EviTrace also minimizes on-chain data storage by keeping
large evidence documents and forensic reports off-chain.

The project aims to support more efficient digital evidence
management and reduce unnecessary duplication of physical
documentation.

The environmental impact of a production deployment would
depend on hosting infrastructure, transaction volume and
institutional operational practices.

### Social Sustainability

Reliable legal evidence management is important for
institutional accountability and public trust.

EviTrace aims to contribute to:

- Improved evidence traceability.
- Reduced opportunities for undetected record modification.
- More accountable institutional operations.
- More efficient independent auditing.
- Better protection of confidential information.
- Increased trust in evidence management processes.

The project aligns with the broader objectives of:

**United Nations Sustainable Development Goal 16 —
Peace, Justice and Strong Institutions.**

EviTrace is intended to support more transparent, accountable
and effective institutional processes while respecting
the confidentiality requirements of legal investigations.

It is a technological support mechanism rather than a
replacement for legal procedures, institutional governance
or judicial decision-making.

---

## Current Development Status

### Completed Blockchain Infrastructure

- [x] Project concept and problem identification.
- [x] Modular system architecture.
- [x] Shared monorepo infrastructure.
- [x] Cardano development environment.
- [x] Cardano smart contract implementation.
- [x] Institutional supervisor registry infrastructure.
- [x] Evidence NFT minting and lifecycle contracts.
- [x] Cardano transaction SDK.
- [x] Transaction witness merging and signature verification.
- [x] Live Cardano Preprod transaction validation.
- [x] Independent Cardano Oversight SDK.
- [x] Historical evidence lifecycle reconstruction.
- [x] Live Oversight verification.
- [x] Shared Cardano SDK documentation.
- [x] Common three-institution deployment configuration generation.
- [x] Midnight Compact authorization contract.
- [x] Midnight credential registry infrastructure.
- [x] Midnight authorization utilities.
- [x] Midnight contract compilation and local testing.

### Application Integration Status

The institutional applications are maintained by independent
application developers.

| Component | Final Submission Status |
|---|---|
| Police A Application | Done |
| Police B Application | Done |
| GAD Application | Done |
| Oversight Application | Done |
| Police A Supervisor Registry | Done |
| Police B Supervisor Registry | Done |
| GAD Supervisor Registry | Done |
| Inter-Application Communication | Done |
| Four-Application Integration Testing | Done |
| Hosted Prototype Deployment | Done |
| Demonstration Video | Done |

### Deferred Development

- [ ] Midnight public network deployment.
- [ ] Live Midnight proof generation and verification.
- [ ] Complete dual-blockchain application integration.
- [ ] Dynamic institutional onboarding.
- [ ] Production-level security evaluation.
- [ ] Real-world institutional pilot deployment.

---

## Current Limitations

EviTrace is a competition prototype and is not intended
to process real legal evidence in its current form.

The following limitations are acknowledged.

### Testnet Deployment

The Cardano infrastructure operates on the Preprod testnet.

The demonstration wallets and assets are exclusively intended
for development and testing.

### Midnight Public Deployment

The Midnight authorization infrastructure has been implemented
and locally tested, but public deployment remains incomplete.

Consequently, the current Cardano-based prototype does not
provide complete live dual-blockchain privacy-preserving
authorization.

### Blockchain Provider Dependencies

The prototype currently depends on external blockchain
provider infrastructure for data access and transaction services.

Long-term deployment requires a sustainable provider strategy,
including alternative providers and infrastructure redundancy.

### Institutional Onboarding

The current Cardano deployment uses a predefined set of
participating institutions.

Adding new institutions may require new contract parameterization,
deployment configuration and architectural extensions.

Dynamic institutional onboarding remains a future improvement.

### Public Blockchain Metadata

Cardano transactions and blockchain state are publicly
verifiable.

Although confidential evidence remains off-chain, some
transaction relationships and institutional metadata may
still be visible.

### Evidence Authenticity

A valid cryptographic commitment demonstrates consistency
with previously registered data.

It does not independently prove that the original physical
evidence was authentic, accurately collected or legally admissible.

### Cross-Chain Integration

Native atomicity and cryptographic binding between all
Cardano operations and Midnight authorization proofs are
not part of the current prototype.

### Production Security

Before handling real legal evidence, the system would require:

- Independent security audits.
- Institutional identity governance.
- Legal and regulatory compliance evaluation.
- Secure production key management.
- Data protection and retention policies.
- Infrastructure resilience testing.
- Disaster recovery procedures.
- Controlled real-world pilot testing.

---

## Future Development

The long-term vision of EviTrace is to become a reusable
privacy-preserving evidence verification infrastructure
for independent legal institutions.

Planned future improvements include:

### Complete Midnight Integration

- Public Midnight contract deployment.
- Live privacy-preserving authorization proofs.
- Wallet integration improvements.
- Application-level verification of Midnight authorizations.
- Stronger binding between Cardano operations and
  Midnight authorization results.

### Dynamic Institutional Onboarding

- Institution registration workflows.
- Wallet ownership verification.
- Institutional identity governance.
- Dynamic authorization infrastructure.
- Support for additional police stations and forensic institutions.

### Enhanced Evidence Protection

- Advanced encryption of confidential evidence documents.
- Secure institutional key exchange.
- Improved commitment opening management.
- Controlled evidence access and disclosure.
- Investigation of post-quantum cryptographic protection.

### Advanced Oversight

- Automated inconsistency detection.
- Institutional risk monitoring.
- Audit report generation.
- Improved event correlation.
- Configurable alert mechanisms.
- Broader independently verifiable audit coverage.

### Wider Justice Ecosystem Integration

- Judicial authority interfaces.
- Authorized legal professional access.
- Court-related evidence verification.
- Integration with existing case management systems.
- Compatibility with institutional document management platforms.

### Production Infrastructure

- Independent security assessments.
- Provider redundancy.
- Performance and scalability testing.
- Disaster recovery mechanisms.
- Secure institutional deployment pipelines.
- Real-world pilot programs.

---

## Technical Documentation

Detailed blockchain implementation and integration
documentation is maintained within the repository.

### Cardano Documentation

| Document | Description |
|---|---|
| [Blockchain SDK](packages/blockchain-sdk/README.md) | Shared SDK overview |
| [Architecture](packages/blockchain-sdk/docs/architecture.md) | Blockchain SDK architecture |
| [Getting Started](packages/blockchain-sdk/docs/getting-started.md) | Initial SDK configuration |
| [Deployment Guide](packages/blockchain-sdk/docs/deployment-guide.md) | Institutional contract deployment |
| [API Reference](packages/blockchain-sdk/docs/api-reference.md) | Available SDK interfaces |
| [Transaction Workflows](packages/blockchain-sdk/docs/transaction-workflows.md) | Evidence and registry operations |
| [Wallet Integration](packages/blockchain-sdk/docs/wallet-integration.md) | Institutional wallet and signing integration |
| [Backend Integration](packages/blockchain-sdk/docs/backend-integration.md) | Backend application integration |
| [Oversight Integration](packages/blockchain-sdk/docs/oversight-integration.md) | Independent blockchain verification |
| [Testing Results](packages/blockchain-sdk/docs/testing-results.md) | Blockchain validation results |
| [Troubleshooting](packages/blockchain-sdk/docs/troubleshooting.md) | Common integration issues |

### Additional Documentation

- [Wallet SDK](packages/wallet-sdk/README.md)
- [Midnight Infrastructure](blockchain/midnight/README.md)
- [Cardano Smart Contracts](blockchain/cardano/)
- [Institutional Applications](apps/)

---

## Our Team

### Team Cipher

EviTrace is developed by a team of undergraduate engineering
students from the University of Peradeniya, Sri Lanka,
as part of UniHack Sri Lanka 2026.

Our team brings together interests in software engineering,
blockchain technology, cybersecurity and privacy-preserving
systems to address real-world challenges in legal evidence
management.

### Team Members

| Name | Role | GitHub |
|---|---|---|
| Vinusha Dayananda | Team Lead and Blockchain Development | [VinushaDayananda](https://github.com/VinushaDayananda) |
| M H Githmal Chavishka | Application Development | [githmalchavishka2-ctrl](https://github.com/githmalchavishka2-ctrl) |
| S N V N Senadheera | Application Development | [senath08](https://github.com/senath08) |
| U T Navoda Perera | Application Development | [navodap](https://github.com/navodap) |

---

## Acknowledgements

We extend our appreciation to the UniHack Sri Lanka 2026
organizing committee, CoinCeylon, mentors and ecosystem
partners for providing the opportunity to explore innovative
blockchain solutions for real-world challenges.

We also acknowledge:

- The Cardano developer community.
- The Midnight developer community.
- The Aiken development team.
- The Mesh SDK community.
- The 1AM Wallet development team.
- The open-source software community.

Their technologies, documentation and ecosystem support
have contributed to the development of EviTrace.

---

## License

EviTrace is an open-source project licensed under the
[Apache License 2.0](LICENSE).

---

<p align="center">
    <strong>Verify what matters. Protect what is sensitive.</strong>
</p>

<h3 align="center">
Verifiable Evidence. Protected Privacy. Accountable Institutions.
</h3>

<p align="center">
Built by Team Cipher | UniHack Sri Lanka 2026
</p>