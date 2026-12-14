<h1 align="center">EviTrace</h1>

<h3 align="center">Verifiable Evidence. Protected Privacy. Accountable Institutions</h3>

<p align="center">Privacy-Preserving Decentralized Legal Evidence Management Infrastructure</p>

<p align="center">Developed by <strong>Team Cipher</strong> for UniHack Sri Lanka 2026</p>

<p align="center">
    <img src="https://img.shields.io/badge/UniHack-2026-orange" alt="UniHack">
    <img src="https://img.shields.io/badge/Cardano-Blockchain-blue" alt="Cardano">
    <img src="https://img.shields.io/badge/Midnight-Privacy-purple" alt="Midnight">
    <img src="https://img.shields.io/badge/Status-In%20Development-yellow" alt="Development Status">
    <img src="https://img.shields.io/badge/License-Apache%202.0-green" alt="License">
</p>

## Project Overview

**EviTrace** is a privacy-preserving, decentralized legal evidence management infrastructure designed to enhance the integrity, traceability, transparency and accountability of legal evidence throughout its lifecycle.

The platform connects police stations, forensic laboratories and oversight authorities through a shared blockchain-enabled verification infrastructure, while allowing each institution to maintain control over its own confidential data and internal operations.

EviTrace combines two complementary blockchain technologies:

- **Cardano** - To establish a verifiable chain of custody, maintain evidence integrity and enforce evidence lifecycle rules through ssmart contracts.

- **Midnight** - To enable privacy-preserving credential verification and institutional authorization without publicly revealing sensitive information.

By combining blockchain technology, smart contracts and zero-knowledge proofs, EviTrace aims to create a more trustworthy, secure and accountable legal evidence management ecosystem.

## The Problem

Legal evidence plays a critical role in criminal investigations and judicial proceedings. Throughout its lifecycle, evidence may pass through multiple police stations, forensic laboratories and oversight authorities.

However, traditional evidence management systems face several significant challenges:

- **Fragmented Information** : Institutions maintain separate records and databases, making cross-institutional coordination and information sharing difficult.

- **Evidence Tampering** : Unauthorized modifications to evidnce records and forensic reports can be difficult to detect and independently verrify.

- **Chain of Custody Gaps** : Evidence trnasfers between institutions may create inconsistencies in custody records, making it difficult to establish a reliable evidence history.

- **Lack of Accountability** : Identifying who performed, approved or authorized a particular action can be challenging without independently verifiable records.

- **Privacy and Confidentialilty Concerns** : Legal evidence contains sensitive information that cannot be openly  shared, creating a challenge between transparency and confidentiality.

- **Complex Auditing Processes** : Oversight authorities may need to collect and verify records from multiple institutions, resulting in time-consuming and complex investigations.

These challenges highlight the need for a shared, verifiable and privacy-preserving infrastructure that strengthens trust between institutions without compromising their independence or the confidentiality of legal evidence.

## Our Solution

EviTrace introduces a privacy-preserving, blockchain-enabled infrastructure that connects independent legal institutions through a shared layer of trust and verification.

Rather than replacing existing institutional systems or creating a centralized evidence database, EviTrace enables institutions to securely collaborate while maintaining control over their own data and internal operations.

Our solution is built around six core principle:

- **Decentralized Institutional Collaboration** : Enables secure communication and evidence exchange between police stations, forensic laboratories and oversight authorities.

- **Verifiable Evidence Identity** : Establishes a unique blockchain-based digital identity for each registered evidence item.

- **Traceable Chain of Custody** : Uses Cardano smart contracts to enforce evidence lifecycle rules and maintain a verifiable history of custody transfers.

- **Evidence Integrity** : Uses cryptographic commitments to detect unauthorized modifications to registered evidence records and forensic reports.

- **Privacy-Preserving Authorization** : Leverages Midnight smart contracts and zero-knowledge proofs to verify institutional credentials and authorized actions without publicly exposing sensitive information.

- **Accountable Oversight** : Enables authorized oversight authorities to review evidence histories, verify institutional actions and identify inconsistencies.

By combining these principles, EviTrace aims to strengthen trust between independent institutions while preserving the confidentiality of legal evidence.

**Verify what matters. Protect what is sensitive.**

## Target Users

EviTrace is designed for institutions involved in the collection, management, examination and oversight of legal evidence.

### Police Stations

- Register criminal cases and associated evidence
- Maintain verifiable evidence custody records
- Securely transfer evidence betwenn police stations
- Request forensic examinations directly from the Government Analyst's Department
- Receive and verify forensic reports

**Key Benefits** : Improved evidence traceability, integrity and cross-institutional collaboration.

### Government Analyst's Department (GAD)

- Receive evidence and examination requests from police stations
- Conduct forensic examinations and prepare analytical reports
- Manage analyst and supervisor authorization workflow
- Securely release verified forensic reports to relevant institutions

**Key Benefits** : Enhanced forensic report integrity, confidentiality and institutional accountability.

### Oversight Authorities

- Review evidence lifecycle and chain of custody records
- Verify institutional actions and authorizations
- Access confidential information within authorized audit scopes
- Identify inconsistencies and potential unauthorized modifications

**Key Benefits** : More transparent, efficient and independently verifiable auditing.

### Wider Justice Ecosystem

EviTrace also aims to indirectly benefit judicial authorities, investigators and justice-sector administrators by improving the reliability and trustworthiness of legal evidence records.

The prototype represents two police stations, the Government Analyst's Department and an Oversight Authority. However, the architecture is designed to accommodate additional authorized institutions without requiring a centralized evidence database.

## Key Capabilities

EviTrace is designed to provide the following capabilities through its integrated institutional and blockchain infrastructure.

| Capability | Description |
|---|---|
| Digital Evidence Identity | Assign a unique blockchain-based identity to each registered evidence item. |
| Verifiable Chain of Custody | Maintain a traceable history of evidence ownership, custody transfers and lifecycle events |
| Cross-Institutional Interoperability | Enable secure communication and evidence exchange between authorized institutions. |
| Evidence Integrity Verification | Detect modifications to registered evidence records and forensic reports using cryptographic commitments. |
| Smart Contract Enforcement | Enforce authorized actions and valid evidence lifecycle transitions through smart contracts. |
| Privacy-Preserving Verification | Verify institutional credentials and authorizations using zero-knowledge proofs without publicly exposing sensitive information. |
| Seperation of Duties | Ensure sensitive operations, such as forensic report approval, require appropriate and distinct institutional roles. |
| Selective Disclosure | Allow authorized parties to access relevant information without exposing unnecessary confidential data. |
| Independent Auditing | Enable oversight authorities to verify evidence histories, institutional actions and record integrity |
| Institutional Data Sovereignity | Allow each institution to retian control over its own confidential records and private database |

### What Makes EviTrace Different?

EviTrace brings together three complementary capabilities:

- **Verifiable through Cardano**
- **Privacy through Midnight**
- **Institutional independence through decentralized architecture**

Instead of requiring institutions to trust a single centralized authority, EviTrace aims to enable them to independently verify shared evidence records while preserving confidentiality and operational independence.

## System Architecture

EviTrace follows a decentralized, modular architecture in which independent institutional applications collaborate through secure communication interfaces and shared blockchain infrastructure.

Each institution operates its own frontend, backend and private database, ensuring institutional independence and data sovereignty.

Authorized police stations can communicate with one another and with the Government Analyst's Department, while the Oversight Authority can access relevant records within its authorized audit scope.

The architecture consists of four primary layers:

- **Institutional Layer** : Independent applicationss operated by participating institutions.
- **Communication Layer** : Secure inter-institutional communication and controlled information exchange.
- **Integration Layer** : Shhared EviTrace SDKs and dual blockchain wallet integration.
- **Blockchain Layer** : Cardano and Midnight smart contracts providing evidence verification and privacy-preserving institutional authorization.

### High-Level Architecture

```mermaid
flowchart TB

    subgraph Institutions["Institutional Apllication Layer"]
        direction LR
        PA["Police Station A<br/>Frontend | Backend | Private DB"]
        PB["Pllice Station B<br/>Frontend | Backend | Private DB"]
        GAD["Government Analyst's Department<br/>Frontend | Backend | Private DB"]
        OA["Oversight Application<br/>Frontend | Backend | Private DB"]
    end

    PA <-->|Evidence Exchange| PB
    PA <-->|Evidence and Reports| GAD
    PB <-->|Evidence and Reports| GAD

    OA <-.->|Authorized Auditing| PA
    OA <-.->|Authorized Auditing| PB
    OA <-.->|Authorized Auditing| GAD

    subgraph Integration["Shared EviTrace Integration Layer"]
        SDK["Blockchain SDK and Shared Packages"]
        WSDK["Wallet SDK"]
        WALLET["1AM Wallet"]
        WSDK <--> WALLET
    end

    PA --- Integration
    PB --- Integration
    GAD --- Integration
    OA --- Integration

    subgraph Cardano["Cardano Blockchain"]
        direction TB
        MINT["Evidence NFT Minting Policy"]
        SPEND["Evidence Lifecycle Validator"]
        STATE["Verifiable Evidence State"]
        MINT --> STATE
        SPEND --> STATE
    end

    subgraph Midnight["Midnight Blockchain"]
        direction TB
        CONTRACT["Credential and Authorization Contract"]
        PROOF["Privacy-Preserving Verification"]
        CONTRACT --> PROOF
    end

    SDK --> Cardano
    SDK --> Midnight
    WALLET --> Cardano
    WALLET --> Midnight

    classDef institution fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef integration fill:#ecfdf5,stroke:#059669,color:#064e3b
    classDef cardano fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    classDef midnight fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95

    class PA,PB,GAD,OA institution
    class SDK,WSDK,WALLET integration
    class MINT,SPEND,STATE cardano
    class CONTRACT,PROOF midnight
```

*Proposed EviTrace system architecture. Shared SDKs are embedded within institutional applications rather than operated as a centralized service. Smart contract implementation is ongoing.*

### Smart Contract Components

EviTrace is designed around three complementary smart contract components distributed across Cardano and Midnight.

| Smart Contract | Blockchain | Responsibility |
|---|---|---|
| Evidence NFT Minting Policy | Cardano | Establishes a unique digital identity for each registered evidence item and controls NFT issuance |
| Evidence Lifecycle Validator | Cardano | Enforces valid custody transfers, evidence lifecycle transitions and integrity commitments |
| Credential and Authorization Contract | Midnight | Enables privacy-preserving credential verification, institutional authorization, seperation of duties and scoped disclosure |

Cardano provides the verifiable evidence lifecycle, while Midnight provides privacy-preserving institutional authorization.

### Architectural Principles

- **Institutional Independence** : Each institution maintains its own application and private database.
- **Direct Interperability** : Authorized police stations can communicate directly with other police stations and the Government Analyst's Department.
- **Privacy by Design** : Confidential evidence, forensic reports and personal information remain in controlled off-chain storage.
- **Shared Verifiability** : Blockchain commitments and smart contracts provide independently verifiable evidence records and authorization results.
- **Scalability** : Additional authorized institutions can be integrated without introducing a centralized evidence database.
- **Modularity** : Institutional applications, shared SDKs and smart contracts can be developed and maintained independently.

## Why Cardano and Midnight

EviTrace combines Cardano and Midnight to address two fundamental requirements of legal evidence management: verifiability and confidentiality.

### Cardano - Verifiable Evidence Infrastructure

Cardano serves as the foundation for maintaining a verifiable and tamper-evident evidence lifecycle.

Its role within EviTrace includes:

- Establishing unique digital identities for evidence through NFTs.
- Maintaining independently verifiable chain of custody records.
- Enforcing evidence lifecycle rules through smart contracts.
- Recording cryptographic commitments to evidence and forensic reports.
- Preventing unauthorized evidence state transitions.

Cardano enables participating institutions to independently verify shared evidence records without relying solely on another institution's private database.

### Midnight - Privacy Preserving Authorization

Legal evidence management involves sensitive information that cannot be publicly disclosed.

Midnight introduces privacy preserving capabilities through zero-knowledge proofs and confidential smart contract interactions.

Its role within EviTrace includes:

- Verifying institutional credentials without publicly revealing underlying private information
- Enforcing role-based authorization for sensitive operations
- Supporting seperation of duties between analyst and supervisors
- Verifying forensic reposrt authorization
- Supporting selective disclosure for authorized oversight

Midnight enables institutions to verify whether an action was properly authorzied while protecting sensitive information.

### Why Combine Both

| Cardano | Midnight |
|---|---|
| Evidence identity |Private credential verification |
| Chain of Custody | Institutional authorization |
| Evidence state transitions | Privacy-Preserving prrofs |
| Integrity commitments | Selective disclosure |
| Public verifability | Confidentiality |

Cardano answers:

**Is the evidence record consistent with its verified history?**

Midnight answers:

**Was the action authorized without unnecessarily revealing sensitive information?**

Together EviTrace application layer indepdently verifies and associates records from both blockchains.


## Development Status

> EviTrace is currently under active development as part of
> UniHack Sri Lanka 2026.

The project follows a modular development approach, allowing
institutional applications, blockchain infrastructure and smart
contracts to be developed in parallel.

### Completed

- [x] Project concept and problem identification.
- [x] System architecture design.
- [x] Monorepo and shared package structure.
- [x] Cardano development environment configuration.
- [x] Midnight development environment configuration.
- [x] Shared Blockchain SDK foundation.
- [x] Dual-blockchain wallet integration using 1AM Beta.
- [x] Initial blockchain connectivity and transaction testing.

### In Progress

- [ ] Institutional application development.
- [ ] Cardano smart contract implementation.
- [ ] Midnight smart contract implementation.
- [ ] Cross-institutional communication.
- [ ] Application-level blockchain integration.

### Upcoming

- [ ] Privacy-preserving authorization and verification.
- [ ] Smart contract testing and testnet deployment.
- [ ] End-to-end evidence lifecycle demonstration.
- [ ] System integration and security testing.
- [ ] Final prototype documentation and deployment.

### Technical Documentation

Detailed technical documentation is maintained separately
and will continue to evolve alongside the project.

- [Wallet SDK](packages/wallet-sdk/README.md)
- [Midnight Development Environment](blockchain/midnight/README.md)

Complete setup instructions, application demonstrations and
technical implementation details will be added upon completion
of the integrated prototype.


## Our Team

**Team Cipher**

EviTrace is developed by a team of undergraduate engineering
students from the University of Peradeniya, Sri Lanka, as part
of UniHack Sri Lanka 2026.

Our team brings together interests in software engineering,
blockchain technology, cybersecurity and privacy-preserving
systems to address real-world challenges in legal evidence
management.

### Team Members

| Name | Role | GitHub |
|---|---|---|
| Vinusha Dayananda | Team Lead & Blockchain Development | https://github.com/VinushaDayananda |
| M H Githmal Chavishka | Application Development | https://github.com/githmalchavishka2-ctrl |
| S N V N Senadheera | Application Development | https://github.com/senath08 |
| U T Navoda Perera | Application Development | https://github.com/navodap/navodap |

## Acknowledgements

We extend our appreciation to the UniHack Sri Lanka 2026
organizing committee, mentors and ecosystem partners for
providing the opportunity to explore innovative blockchain
solutions for real-world challenges.

We also acknowledge the Cardano and Midnight developer
communities for their open-source technologies, development
resources and ecosystem support.

## License

EviTrace is an open-source project licensed under the
[Apache License 2.0](LICENSE).

---

<h3 align="center">
Verifiable Evidence. Protected Privacy. Accountable Institutions.
</h3>

<p align="center">
Built by Team Cipher | UniHack Sri Lanka 2026
</p>
