# EviTrace Cardano Deployment Guide

## 1. Overview

EviTrace uses deterministic Smart Contract parameterization to establish the institutional authorization and evidence custody infrastructure.

Deployment involves configuring institutional identities, preparing Treasury UTxOs, initializing institutional Supervisor Registry NFTs, and distributing a consistent Evidence contract configuration.

The current SDK transaction integration targets Cardano Preprod.

## 2. Deployment Responsibilities

| Responsibility | Owner |
|---|---|
| Shared Smart Contract implementation | Blockchain development team |
| SDK implementation | Blockchain development team |
| Institutional wallet creation | Application developers |
| Treasury funding and collateral preparation | Application developers |
| Administrator and Treasury signing | Respective institution |
| Shared deployment configuration coordination | All participating institutions |
| Deployment verification | Blockchain and application developers |
| Oversight verification access | Oversight application developer |

Institutional private keys and wallet mnemonics do not need to be shared with the blockchain development team.

Only public wallet identities, addresses, UTxO references, and the resulting deployment configuration are required for coordination.

## 3. Define the Participating Institutions

The planned EviTrace prototype contains:

- Police A.
- Police B.
- Government Analyst Department (GAD).
- Oversight application.

Police A, Police B, and GAD participate in evidence custody operations.

The Oversight application primarily performs read-only verification and does not need to be configured as an Evidence custodian for that purpose.

The existing positive Preprod deployment was verified using one Police institution and one GAD institution.

A deployment containing both Police institutions requires a newly agreed shared institution configuration.

## 4. Prepare Institutional Wallet Identities

Each institution must identify the following Cardano payment verification key hashes:

| Identity | Required purpose |
|---|---|
| Administrator | Registry initialization and supervisor replacement |
| Treasury | Transaction funding and institutional authorization |
| Supervisor | Initial institutional approval authority |
| Officer | Authorized operational actions |
| Examiner | GAD examination report authorization |

Administrator, Treasury, and initial Supervisor identities must be distinct.

Operational actors must satisfy the distinct signer requirements of the relevant Smart Contract operation.

Use payment verification key hashes, not staking key hashes, wallet display names, or full wallet addresses.

## 5. Resolve Payment Verification Key Hashes

The Mesh SDK provides a utility for resolving a payment key hash from a wallet address.

```typescript
import {
    resolvePaymentKeyHash,
} from "@meshsdk/core";

const paymentKeyHash = resolvePaymentKeyHash(
    walletAddress
);
```

A Cardano payment verification key hash is represented as 56 hexadecimal characters.

Ensure the address belongs to a key-controlled wallet and corresponds to the intended institutional identity.

## 6. Prepare Treasury Funds

Each institutional Treasury requires sufficient Preprod test ADA to support:

- Registry NFT initialization.
- Registry state minimum ADA.
- Evidence registration where applicable.
- Evidence state transition fees.
- Separate collateral.
- Subsequent operational transactions.

The Treasury should contain multiple independently selectable UTxOs.

An illustrative testing allocation is:

| UTxO purpose | Example allocation |
|---|---:|
| Collateral | 10 tADA |
| Registry seed | 5 tADA |
| Evidence seed for Police | 5 tADA |
| Operational funding | 100 tADA or more |

These values are testing examples, not mandatory protocol requirements.

Actual minimum output values, collateral requirements, execution costs, and transaction fees must be evaluated using the relevant network protocol parameters.

## 7. Select Unique Registry Seed References

Each institution must reserve one unique Treasury-owned UTxO for Registry initialization.

The SDK represents an output reference using the following structure:

```typescript
const registrySeed = {
    transactionId: "64-character-hexadecimal-transaction-id",
    outputIndex: 0,
};
```

Replace the example transaction ID and output index with an actual available UTxO reference.

The seed UTxO is consumed during Registry initialization.

Its original reference remains part of the immutable Registry contract configuration after consumption.

Do not select another seed when reconstructing an existing Registry deployment.

## 8. Generate the Shared Deployment Configuration

```typescript
import {
    InstitutionKind,
    createCardanoDeploymentConfig,
} from "@evitrace/blockchain-sdk";

const deployment = createCardanoDeploymentConfig({
    network: "preprod",

    institutions: [
        {
            id: "police-a",
            kind: InstitutionKind.Police,
            administrator: policeAAdministratorHash,
            treasury: policeATreasuryHash,
            seed: policeARegistrySeed,
        },
        {
            id: "police-b",
            kind: InstitutionKind.Police,
            administrator: policeBAdministratorHash,
            treasury: policeBTreasuryHash,
            seed: policeBRegistrySeed,
        },
        {
            id: "gad",
            kind: InstitutionKind.GovernmentAnalyst,
            administrator: gadAdministratorHash,
            treasury: gadTreasuryHash,
            seed: gadRegistrySeed,
        },
    ],
});
```

All variables representing institutional identities and seed references must be supplied using actual agreed deployment information.

Institution IDs are application-level configuration identifiers.

Institution Treasury identities and Registry NFT identities are included in the on-chain authorization configuration.

## 9. Understand Deterministic Parameterization

The deployment configuration generates:

- A separately parameterized Supervisor Registry contract for each institution.
- A unique Registry policy ID and NFT identity for each institution.
- A shared Evidence contract parameterized with the trusted institutions.

The following changes may produce different contract identities:

- Administrator identity changes during Registry parameterization.
- Treasury identity changes.
- Registry seed changes.
- Trusted institution configuration changes.
- Institution ordering changes.
- Compiled Smart Contract changes.

Supervisor replacement through an existing Registry transaction does not require reparameterizing the Registry or Evidence contract.

## 10. Persist and Distribute the Configuration

The shared configuration must be preserved before initialization transactions are submitted.

```typescript
import { writeFile } from "node:fs/promises";

await writeFile(
    "cardano-deployment.json",
    JSON.stringify(deployment, null, 2),
    "utf8"
);
```

This is an illustrative application-level configuration persistence example.

The SDK does not automatically distribute or persist deployment configurations.

All participating application developers must receive and use the same deployment configuration.

The configuration contains public blockchain parameters, not wallet private keys.

Its integrity must nevertheless be protected against unauthorized modification.

Do not reconstruct the deployment by selecting new seed UTxOs after initialization.

## 11. Inspect Generated Contract Information

```typescript
for (const institution of deployment.institutions) {
    console.log("Institution:", institution.id);

    console.log(
        "Registry policy ID:",
        institution.registry.policyId
    );

    console.log(
        "Registry asset unit:",
        institution.registry.registryAssetUnit
    );

    console.log(
        "Registry address:",
        institution.registry.address
    );
}

console.log(
    "Evidence policy ID:",
    deployment.evidence.policyId
);

console.log(
    "Evidence address:",
    deployment.evidence.address
);
```

Verify these values across all participating applications before executing deployment transactions.

## 12. Initialize Supervisor Registries

Each institution must independently initialize its Supervisor Registry.

Required signers:

- Institutional Administrator.
- Institutional Treasury.

Example transaction construction:

```typescript
import {
    createTransactionBuilder,
    buildInitializeSupervisorRegistryTx,
} from "@evitrace/blockchain-sdk";

const institution = deployment.institutions.find(
    item => item.id === "police-a"
);

if (!institution) {
    throw new Error("Institution not configured");
}

const result =
    await buildInitializeSupervisorRegistryTx(
        createTransactionBuilder(projectId),
        {
            institution,
            funding,
            initialSupervisor: initialSupervisorHash,
            lockedLovelace: 3000000n,
        }
    );

console.log(result.requiredSigners);
console.log(result.registryAssetUnit);
```

The `funding` object must include the designated Registry seed among its available regular funding inputs.

The Registry seed must not be selected as collateral.

This function constructs the unsigned transaction. It does not independently obtain wallet signatures or submit the transaction.

The locked ADA amount shown is a prototype testing example.

## 13. Collect Registry Initialization Signatures

The application backend must store the original unsigned transaction.

The institutional Administrator and Treasury must independently sign that same transaction body.

The signing process must return compatible partial transaction witness sets.

```typescript
import {
    mergeTransactionWitnesses,
    getTransactionBodyHash,
} from "@evitrace/blockchain-sdk";

const expectedTransactionId =
    getTransactionBodyHash(result.unsignedTx);

const signed = await mergeTransactionWitnesses(
    result.unsignedTx,
    [
        administratorWitness,
        treasuryWitness,
    ]
);

if (!signed.isComplete) {
    throw new Error(
        "Missing required institutional signatures"
    );
}
```

The witness variables must be obtained through the integrating application's wallet signing mechanism.

Actual 1AM partial signing compatibility must be verified before deployment.

## 14. Submit the Registry Transaction

```typescript
import {
    submitSignedTransaction,
} from "@evitrace/blockchain-sdk";

const transactionId = await submitSignedTransaction(
    provider,
    signed.transactionCbor,
    expectedTransactionId
);

console.log("Submitted:", transactionId);
```

Submission does not by itself establish that the Registry NFT was successfully initialized.

Record the transaction ID and reconcile its confirmed blockchain result before retrying any uncertain submission.

## 15. Verify Registry Initialization

After blockchain confirmation:

1. Retrieve the transaction outputs.
2. Identify the expected Registry NFT.
3. Verify that exactly one current state UTxO contains the NFT.
4. Verify the expected Registry contract address.
5. Verify the presence of the inline datum.
6. Decode and verify the initial Supervisor identity.
7. Verify Registry version zero.
8. Confirm that the designated Registry seed was consumed.

Example datum verification:

```typescript
import {
    deserializeSupervisorRegistryDatum,
} from "@evitrace/blockchain-sdk";

const datum = deserializeSupervisorRegistryDatum(
    registryUtxo.output.plutusData
);

if (datum.supervisor !== initialSupervisorHash) {
    throw new Error("Unexpected Registry supervisor");
}

if (datum.version !== 0n) {
    throw new Error("Unexpected initial Registry version");
}
```

The `registryUtxo` must be obtained from the verified current on-chain Registry state.

Provider indexing delays may require bounded retries after confirmation.

## 16. Activate the Evidence Contract

The Evidence contract does not require a separate global initialization NFT.

Once the shared deployment configuration is agreed and the relevant Supervisor Registries have been initialized, authorized Police institutions can construct Evidence registration transactions.

The parameterized Evidence script is included in the appropriate minting or spending transaction witnesses by the SDK.

Every Evidence registration requires a unique available Treasury-owned seed UTxO.

## 17. Update the Active Supervisor

Supervisor replacement is performed through a Registry state transition.

Required signers:

- Institutional Administrator.
- Institutional Treasury.

```typescript
import {
    buildUpdateSupervisorTx,
} from "@evitrace/blockchain-sdk";

const result = await buildUpdateSupervisorTx(
    createTransactionBuilder(projectId),
    {
        institution,
        funding,
        registryUtxo,
        newSupervisor: replacementSupervisorHash,
    }
);
```

The updated Registry transaction must preserve the Registry NFT and increment its state version.

After confirmation, applications must retrieve the new Registry UTxO.

Subsequent Evidence operations must reference the current Registry state and collect authorization from the replacement Supervisor.

The existing Evidence contract configuration remains unchanged.

## 18. Existing Verified Preprod Deployment

The blockchain development team has already verified a temporary two-institution deployment.

### Police Registry

Policy ID:

`7b534e4f1b5bc42f02ffa367a522fee99daf8664ecd0b6d2bba95a2e`

Initialization transaction:

[View Police Registry initialization](https://preprod.cardanoscan.io/transaction/968bf80de06cb01ca9eb06dbb654c7c3ffab8e7c7327e8d6c6274e04f90390ba)

Supervisor replacement transaction:

[View Police Supervisor replacement](https://preprod.cardanoscan.io/transaction/10007230cc97875061dac4e6da37f415344a06d12ede7651f5f410d4f35a2099)

### GAD Registry

Policy ID:

`32a2b0d7594855ada4a426aa2c31fba571f0aab26d951ccad715cae6`

Initialization transaction:

[View GAD Registry initialization](https://preprod.cardanoscan.io/transaction/d8a31070e553b7963b5bee9517055b9e1ba0827ad78148b7a07cf5dba2251be3)

### Shared Evidence Contract

Policy ID:

`7785f34165dd42538bc81796dd6c8c61276099a528a7a260a076402a`

Contract address:

`addr_test1wpmctu6pvhw5y5uteqtedhtv33sjwcye55520gnq5pmyq2sgk2eq5`

Final verified Evidence transaction:

[View examination report recording](https://preprod.cardanoscan.io/transaction/b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d1)

This deployment was created using temporary MeshWallet identities for integration testing.

These contract identities must not be treated as the final application deployment configuration when different institutional wallets or additional institutions are required.

## 19. Deployment Checklist

- [ ] All participating institutions identified.
- [ ] Institutional wallet identities confirmed.
- [ ] Administrator, Treasury, and Supervisor identities are distinct.
- [ ] Treasury wallets funded.
- [ ] Separate collateral UTxOs prepared.
- [ ] Unique Registry seed UTxOs reserved.
- [ ] Shared institution order agreed.
- [ ] Deployment configuration generated and persisted.
- [ ] Contract identities verified across applications.
- [ ] Registry initialization transactions signed.
- [ ] Registry initialization transactions confirmed.
- [ ] Registry NFTs and inline datums independently verified.
- [ ] Shared deployment configuration distributed.
- [ ] Wallet signing compatibility verified.
- [ ] Backend UTxO reservation and reconciliation implemented.

## 20. Security Restrictions

Never share institutional private keys or wallet mnemonics.

Never deploy using temporary debugging blueprints.

Never retry a transaction with uncertain submission status without checking the original transaction ID and relevant on-chain state.

Never regenerate existing Registry configurations using new seed references.

Never assume local script evaluation guarantees ledger acceptance.

The current deployment design fixes trusted institution identities during Evidence contract parameterization. Adding institutions or replacing immutable administrative identities requires a new deployment strategy.

Existing Evidence NFTs do not automatically migrate to a newly parameterized contract.

The prototype deployment procedure must not be considered a production Mainnet deployment or an independent security audit.