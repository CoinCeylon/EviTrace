# EviTrace Cardano Oversight Integratio

## 1. Overview

The Cardano Oversight SDK provides read-only access to
EviTrace evidence states, institutional registries,
transaction confirmations, historical custody records,
and blockchain commitment verification.

It allows the Oversight Application to independently
inspect Cardano Preprod records without requiring
institutional wallet access.

## 2. Requirements

- Node.js 22 or compatible runtime
- @evitrace/blockchain-sdk
- Cardano Preprod Blockfrost project ID
- Shared public Cardano deployment configuration
- Evidence NFT asset unit

No wallet mnemonic, private key, transaction funding,
collateral, or wallet connection is required.

The Blockfrost project ID must remain in the backend
environment and must not be exposed to frontend clients.

## 3. Initialize the Audit Client

```typescript
import {
    createCardanoAuditClient,
} from "@evitrace/blockchain-sdk";

const auditor = createCardanoAuditClient({
    projectId: process.env.BLOCKFROST_PROJECT_ID!,
    deployment: deploymentConfig,
    minimumConfirmations: 1,
});
```

The deployment configuration must match the deployment
used by the participating institutional applications.

Institution order, treasury identities, administrator
identities, registry seeds, and contract versions must
remain consistent.

## 4. Evidence Queries

### Retrieve current evidence

```typescript
const evidence = await auditor.getEvidence(assetUnit);
```

The result includes:

- Evidence NFT identity
- Current script address
- Current UTxO reference
- Current custodian
- Pending recipient
- Assigned examiner
- Evidence commitment
- Case link commitment
- Report commitment
- Latest event commitment
- Evidence state version

### Retrieve current custodian

```typescript
const custodian =
    await auditor.getCurrentCustodian(assetUnit);
```

### Retrieve pending transfer

```typescript
const transfer =
    await auditor.getPendingTransfer(assetUnit);
```

Returns null when no transfer is pending.

## 5. Institution Queries

```typescript
const registry =
    await auditor.getInstitutionRegistry(institutionId);

const supervisor =
    await auditor.getCurrentSupervisor(institutionId);
```

These functions retrieve the current institutional
supervisor registry state.

Current supervisor information must not be interpreted
as proof of the supervisor identity at an earlier
historical transaction.

## 6. Transaction Monitoring

```typescript
const transaction =
    await auditor.getTransactionStatus(transactionId);
```

Supported statuses:

| Status | Meaning |
|---|---|
| CONFIRMED | Required confirmations reached |
| PENDING | On-chain but below confirmation threshold |
| FAILED | Script validation failed |
| NOT_FOUND | Transaction not found by the provider |
| UNABLE_TO_VERIFY | Provider or verification failure |

NOT_FOUND does not necessarily mean that a transaction
failed. It may not yet be indexed or included on-chain.

The application should separately track locally submitted
transactions that have not yet appeared on-chain.

## 7. Evidence and Custody History

```typescript
const history =
    await auditor.getEvidenceHistory(assetUnit);

const custody =
    await auditor.getCustodyHistory(assetUnit);
```

Recognized evidence events:

- REGISTER_EVIDENCE
- INITIATE_TRANSFER
- ACCEPT_TRANSFER
- ASSIGN_EXAMINER
- RECORD_REPORT
- UNKNOWN

Transfer initiation does not change the actual custodian.
Custody changes after successful transfer acceptance.

Historical reconstruction validates evidence output
references and sequential state versions.

## 8. Commitment Verification

### Evidence commitment

```typescript
const result =
    await auditor.verifyEvidenceIntegrity({
        assetUnit,
        evidenceCommitment: expectedCommitment,
    });
```

### Historical event commitment

```typescript
const result =
    await auditor.verifyEventCommitment({
        assetUnit,
        transactionId,
        eventCommitment: expectedCommitment,
    });
```

### Report commitment

```typescript
const result =
    await auditor.verifyReportCommitment({
        assetUnit,
        reportCommitment: expectedCommitment,
    });
```

Expected commitments must be independently calculated
from the original off-chain content using the agreed
commitment-generation procedure.

Do not simply retrieve an on-chain commitment and compare
it against itself.

A matching commitment demonstrates consistency with
the registered commitment, not factual authenticity
of the original evidence.

## 9. Consolidated Evidence Audit

```typescript
const audit =
    await auditor.auditEvidence(assetUnit);
```

Audit statuses:

| Status | Meaning |
|---|---|
| VERIFIED | All implemented audit checks passed |
| INCONSISTENT | An inconsistency was detected |
| INCOMPLETE | Required history or confirmation is missing |
| UNABLE_TO_VERIFY | Verification could not be completed |

Audit checks include:

1. Current evidence state
2. Historical UTxO continuity
3. Registration presence
4. Continuous state versions
5. Immutable evidence identity
6. Recognized lifecycle transitions
7. Current state consistency
8. Latest transaction confirmation
9. Current state stability during the audit

The application should display individual failed checks
and their descriptions rather than only the final status.

An incomplete or unavailable result must not automatically
be treated as evidence tampering.

## 10. JSON Serialization

The SDK uses bigint for state versions.

Before returning results through a JSON API:

```typescript
const json = JSON.stringify(
    audit,
    (_, value) =>
        typeof value === "bigint"
            ? value.toString()
            : value
);
```

## 11. Suggested Backend Endpoints

| Method | Endpoint | SDK Function |
|---|---|---|
| GET | /evidence/:assetUnit | getEvidence |
| GET | /evidence/:assetUnit/custodian | getCurrentCustodian |
| GET | /evidence/:assetUnit/transfer | getPendingTransfer |
| GET | /evidence/:assetUnit/history | getEvidenceHistory |
| GET | /evidence/:assetUnit/custody | getCustodyHistory |
| GET | /institutions/:id/registry | getInstitutionRegistry |
| GET | /institutions/:id/supervisor | getCurrentSupervisor |
| GET | /transactions/:id | getTransactionStatus |
| POST | /verify/evidence | verifyEvidenceIntegrity |
| POST | /verify/event | verifyEventCommitment |
| POST | /verify/report | verifyReportCommitment |
| GET | /evidence/:assetUnit/audit | auditEvidence |

These endpoints are suggested integration patterns,
not HTTP endpoints provided by the SDK.

The Oversight developer is responsible for backend
authentication, authorization, request validation,
rate limiting, caching, and frontend integration.

## 12. Validation Results

Validation completed against Cardano Preprod.

| Category | Result |
|---|---|
| Existing Cardano SDK tests | 179/179 passed |
| Audit unit tests | 22/22 passed |
| Query and audit client tests | 20/20 passed |
| Live Oversight validation | 13/13 passed |
| Consolidated audit checks | 9/9 passed |
| Live audit result | VERIFIED |
| Modified commitment detection | Successful |

The tested evidence lifecycle included:

1. Police A evidence registration
2. Police A transfer initiation
3. GAD transfer acceptance
4. GAD examiner assignment
5. GAD report recording

All five historical event commitments were independently
reconstructed from synthetic test inputs and successfully
matched against the on-chain commitments.

The live validation did not submit new transactions.

## 13. Security and Limitations

- The SDK provides provider-based on-chain structural
  consistency and commitment verification.
- It does not independently replay every validator rule.
- It does not independently verify historical transaction
  witnesses or replay the full NFT minting policy.
- It does not verify off-chain institutional signatures
  or the authenticity of physical evidence.
- Institutional document access and signature verification
  remain application-layer responsibilities.
- The live test covers a two-institution Police A-to-GAD
  lifecycle. A complete multi-application workflow
  remains to be tested.
- Provider availability, indexing delays, chain rollbacks,
  and concurrent state updates can affect audit results.
- Historical queries may require multiple provider
  requests and should be cached where appropriate.
- The current implementation uses Cardano Preprod
  Blockfrost infrastructure.
- Production deployment requires additional security
  review, provider resilience, and institutional governance.

## 14. Live Validation Script

The repository contains:

- scripts/oversight-test-config.mjs
- scripts/verify-preprod-oversight.mjs

These scripts reuse the existing development test
deployment.

The test configuration helper may require the original
development test mnemonic to reconstruct that deployment.

This is a test fixture dependency only. The production
Oversight Audit Client does not require wallet secrets.