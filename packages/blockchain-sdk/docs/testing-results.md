# EviTrace Cardano Testing Results

## 1. Executive Summary

The EviTrace Cardano blockchain layer has been implemented and tested using Smart Contract unit tests, SDK regression tests, actual Cardano Preprod transactions, and integration verification checks.

The complete positive evidence lifecycle was successfully executed on Cardano Preprod, including institutional authorization, supervisor replacement, evidence registration, custody transfer, examiner assignment, and examination report recording.

## 2. Testing Summary

| Testing Category | Passed | Failed |
|---|---:|---:|
| Aiken Smart Contract unit tests | 181 | 0 |
| Blockchain SDK regression tests | 179 | 0 |
| Positive Preprod workflow transactions | 8 | 0 |
| Final integration verification checks | 3 | 0 |
| Total successful checks | 371 | — |

The total combines different categories of verification and does not represent 371 independent on-chain transactions.

Earlier development attempts encountered transaction construction, evaluation, and indexing failures. These issues were investigated and addressed before completing the positive workflow.

## 3. Testing Environment

| Component | Configuration |
|---|---|
| Blockchain network | Cardano Preprod |
| Smart contract compiler | Aiken v1.1.24 |
| Aiken standard library | v4.0.0 |
| Plutus version | V3 |
| Mesh SDK | v1.9.1 |
| Blockchain provider | Blockfrost |
| Local evaluator | Scalus |
| Node.js | v22.23.5 |
| npm | v10.9.9 |
| Development environment | WSL2 Ubuntu |
| Test wallet implementation | MeshWallet |

The end-to-end testing environment used temporary wallet identities derived for testing purposes.

No actual institutional wallet credentials were required.

## 4. Smart Contract Unit Testing

The Aiken test suite verified contract logic using constructed transaction contexts.

| Test Category | Passed |
|---|---:|
| Asset identity and derivation | 11 |
| Supervisor Registry validation | 57 |
| Evidence contract validation | 113 |
| Total | 181 |

The tests covered positive operations and invalid transaction conditions.

Major validation areas included:

- Deterministic NFT asset identity.
- Institutional authorization.
- Required signer verification.
- Registry initialization and supervisor replacement.
- Treasury funding restrictions.
- Registry NFT preservation.
- Evidence registration.
- Custody transfer authorization.
- Evidence datum preservation.
- Examiner assignment.
- Examination report recording.
- Rejection of unauthorized state transitions.
- Rejection of unrelated transaction operations.

Execute the Smart Contract test suite from the Cardano project directory:

```bash
cd blockchain/cardano
aiken check
```

Unit tests validate the tested contract logic but do not replace actual ledger integration testing or an independent security audit.

## 5. Blockchain SDK Regression Testing

The final SDK regression suite completed with:

```text
tests 179
pass 179
fail 0
cancelled 0
skipped 0
todo 0
```

The recorded execution duration was approximately 140.89 seconds.

The regression suite covered:

- Asset identity derivation.
- Aiken-compatible CBOR encoding.
- Smart Contract parameterization.
- Deployment configuration validation.
- Registry transaction construction.
- Evidence transaction construction.
- Datum and redeemer serialization.
- Datum deserialization.
- Cryptographic signature verification.
- Partial witness merging.
- Transaction submission validation.
- Treasury funding validation.
- Intermediate change address normalization.

Run the SDK regression suite from the repository root:

```bash
npm test -w @evitrace/blockchain-sdk
```

This command regenerates the SDK contract definitions, compiles the TypeScript source code, and executes the regression tests.

## 6. Verified Preprod Deployment

The reference test deployment contained two custody institutions:

- Police A.
- Government Analyst Department (GAD).

### Police Registry Policy ID

```text
7b534e4f1b5bc42f02ffa367a522fee99daf8664ecd0b6d2bba95a2e
```

### GAD Registry Policy ID

```text
32a2b0d7594855ada4a426aa2c31fba571f0aab26d951ccad715cae6
```

### Shared Evidence Policy ID

```text
7785f34165dd42538bc81796dd6c8c61276099a528a7a260a076402a
```

### Evidence Contract Address

```text
addr_test1wpmctu6pvhw5y5uteqtedhtv33sjwcye55520gnq5pmyq2sgk2eq5
```

### Evidence NFT Asset Name

```text
3a5ed8fe1acc66a81df6b9548ca6e15b528170f56bd96d86d146339a74ef7d95
```

These identifiers belong to the verified temporary test deployment.

A deployment using different institutional identities or additional institutions will produce a different configuration.

## 7. Verified On-Chain Transactions

### Transaction 1 — Initialize Police Supervisor Registry

Transaction ID:

```text
968bf80de06cb01ca9eb06dbb654c7c3ffab8e7c7327e8d6c6274e04f90390ba
```

[View transaction](https://preprod.cardanoscan.io/transaction/968bf80de06cb01ca9eb06dbb654c7c3ffab8e7c7327e8d6c6274e04f90390ba)

Verified results:

- Administrator and Treasury signatures.
- Unique Registry NFT creation.
- Correct Registry script address.
- Correct initial Supervisor identity.
- Registry version zero.
- Three test ADA locked with the Registry NFT.
- Transaction fee of 333,574 lovelace.

### Transaction 2 — Initialize GAD Supervisor Registry

Transaction ID:

```text
d8a31070e553b7963b5bee9517055b9e1ba0827ad78148b7a07cf5dba2251be3
```

[View transaction](https://preprod.cardanoscan.io/transaction/d8a31070e553b7963b5bee9517055b9e1ba0827ad78148b7a07cf5dba2251be3)

Verified results:

- Administrator and Treasury authorization.
- Correct Registry NFT and script state.
- Correct GAD Supervisor identity.
- Registry version zero.

### Transaction 3 — Replace Police Supervisor

Transaction ID:

```text
10007230cc97875061dac4e6da37f415344a06d12ede7651f5f410d4f35a2099
```

[View transaction](https://preprod.cardanoscan.io/transaction/10007230cc97875061dac4e6da37f415344a06d12ede7651f5f410d4f35a2099)

Verified results:

- Administrator and Treasury authorization.
- Supervisor Registry NFT preservation.
- Replacement Supervisor identity.
- Registry version increment from zero to one.

### Transaction 4 — Register Evidence

Transaction ID:

```text
b9e9a95f4c68051aa6245ac7e4b83ad3154ef621e2a60c0a690fb6d4de2dd8ca
```

[View transaction](https://preprod.cardanoscan.io/transaction/b9e9a95f4c68051aa6245ac7e4b83ad3154ef621e2a60c0a690fb6d4de2dd8ca)

Verified results:

- Police Officer, replacement Supervisor, and Treasury signatures.
- Evidence NFT creation.
- Evidence and case link commitments.
- Initial Police custody.
- Evidence version zero.

### Transaction 5 — Initiate Evidence Transfer

Transaction ID:

```text
e7ce51a977ccb2235cc3a898322e98102b8c046bf529d4adbb397752ea463a4e
```

[View transaction](https://preprod.cardanoscan.io/transaction/e7ce51a977ccb2235cc3a898322e98102b8c046bf529d4adbb397752ea463a4e)

Verified results:

- Current Police institutional authorization.
- Police remains the current custodian.
- GAD becomes the pending recipient.
- Evidence version one.

### Transaction 6 — Accept Evidence Transfer

Transaction ID:

```text
9bf3983a479216d89bccc4a6cadb509106af16e700b65d3f73660f5a0432f0bf
```

[View transaction](https://preprod.cardanoscan.io/transaction/9bf3983a479216d89bccc4a6cadb509106af16e700b65d3f73660f5a0432f0bf)

Verified results:

- GAD Officer, Supervisor, and Treasury authorization.
- Custody transferred to GAD.
- Pending recipient cleared.
- Evidence version two.

### Transaction 7 — Assign Examiner

Transaction ID:

```text
935efc8eed658cdfd209c91f9965a3cfe053bf70580e33d388c1608cfdb21cf0
```

[View transaction](https://preprod.cardanoscan.io/transaction/935efc8eed658cdfd209c91f9965a3cfe053bf70580e33d388c1608cfdb21cf0)

Verified results:

- GAD Officer, Supervisor, and Treasury authorization.
- Correct examiner assignment.
- Evidence version three.

### Transaction 8 — Record Examination Report

Transaction ID:

```text
b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d1
```

[View transaction](https://preprod.cardanoscan.io/transaction/b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d1)

Verified results:

- Assigned Examiner, GAD Supervisor, and Treasury signatures.
- Examination report commitment recorded.
- Original evidence and case link commitments preserved.
- Evidence version four.

## 8. Final Verified Evidence State

The final Evidence state UTxO was:

```text
b5fc038b106cc6c34b6788f44ac8abd8a8e25af6f94f973b11a066c75ef7d1#0
```

The decoded final datum contained:

```json
{
    "assetName": "3a5ed8fe1acc66a81df6b9548ca6e15b528170f56bd96d86d146339a74ef7d95",
    "caseLinkCommitment": "dec96c1e58527536e532648de7aab9fe6d342d1cea9d756248bd2417911f93f7",
    "evidenceCommitment": "1629da82b5748c9fb2ae2f03d9d3ffaf2b071457a6e6e1bec20d0845669c6362",
    "custodian": "41871ccd0bf39f29676e09969576320f1cf6b798376c2d17d6e044ef",
    "assignedExaminer": "64dba2cd265ebfc83baa41afddfbd852b3e7fde7358af69f8dbef2cf",
    "pendingRecipient": null,
    "reportCommitment": "296e07b51ad4f481c5f6f8ad997cd748b165b95dc8db8534cd0a1f9a3b68ab4c",
    "eventCommitment": "3f31b00263c654016e2e26bbf7ef27bae44915c56ee632f0dfb8bd0bde574eb6",
    "version": "4"
}
```

The version is represented as a decimal string for JSON compatibility. The decoded SDK value is a bigint.

The commitment values were generated using synthetic test data.

## 9. Verified Evidence State Transitions

| Version | Operation | Custodian | Pending Recipient | Examiner | Report |
|---:|---|---|---|---|---|
| 0 | Registration | Police | None | None | None |
| 1 | Transfer initiation | Police | GAD | None | None |
| 2 | Transfer acceptance | GAD | None | None | None |
| 3 | Examiner assignment | GAD | None | Assigned | None |
| 4 | Report recording | GAD | None | Assigned | Recorded |

The same Evidence NFT remained at the shared Evidence contract throughout the tested lifecycle.

## 10. Multi-Party Signature Verification

The Preprod tests verified:

- Independent signing by multiple temporary wallets.
- Two-party Registry transaction authorization.
- Three-party Evidence transaction authorization.
- Cryptographic verification of transaction witnesses.
- Partial witness merging.
- Required signer identification.
- Preservation of the original transaction body.
- Successful ledger acceptance of the tested transactions.

All required signatures were present for the eight successful workflow transactions.

## 11. Integration Verification

After integrating the Treasury-aware coin selector into the shared SDK, three additional checks were executed.

| Integration Check | Result |
|---|---|
| Scalus transaction evaluation | PASS |
| Blockfrost transaction evaluation | PASS |
| Unauthorized Registry approval rejection | PASS |

The evaluator checks constructed a proposed custody transfer using the existing verified Evidence state.

The unauthorized approval check verified that a non-Administrator signature could not satisfy the explicitly required Administrator signature.

This was an SDK signature verification test, not an invalid transaction submitted to Cardano.

No transactions were submitted during these three integration checks.

## 12. Issues Identified and Resolved

### Intermediate Change Address Validation

The Mesh SDK coin selection process supplied temporary change addresses during intermediate transaction evaluation.

The EviTrace validator correctly rejected outputs that did not belong to the authorized Treasury.

Resolution:

- Implemented a Treasury-aware coin selector wrapper.
- Normalized intermediate change addresses before fee evaluation and transaction size estimation.
- Preserved the original Smart Contract validation conditions.
- Verified both Blockfrost and Scalus evaluation strategies.

### Delayed State UTxO Indexing

A confirmed transaction's output was not always immediately available through address UTxO queries.

Resolution:

- Implemented bounded state retrieval retries in the testing environment.
- Added expected transaction ID checks for state transitions.

### Stale Treasury Funding Inputs

A previously consumed Evidence seed temporarily appeared available through a provider query.

The ledger rejected the attempted reuse.

Resolution:

- Implemented test-level consumed-input tracking.
- Excluded the reserved Evidence seed from unrelated operations.
- Successfully resumed the remaining Evidence lifecycle.

Application backends must implement persistent input reservation and reconciliation rather than depending exclusively on these test-level mechanisms.

## 13. Original Smart Contract Integrity

The original compiled Smart Contract definitions were preserved after debugging.

| Contract | Compiled Size |
|---|---:|
| Supervisor Registry | 2,713 bytes |
| Evidence | 4,859 bytes |

Supervisor Registry unparameterized hash:

```text
fd1763cc202edddc1038212cd886a21e1a8732b9f160552478b44c2e
```

Evidence unparameterized hash:

```text
8360945f7b3eeaeadb513189e3a78886021d5ca2e4793ce5410cd3b2
```

Temporary trace-enabled debugging contracts were not used for the successful on-chain deployment.

## 14. Reference Testing Scripts

The repository contains the following Preprod scripts:

| Script | Purpose |
|---|---|
| preprod-test-environment.mjs | Test wallet, funding, signing, and state retrieval helpers |
| inspect-preprod-wallets.mjs | Inspect test wallet identities and balances |
| transfer-test-ada.mjs | Transfer test ADA |
| prepare-preprod-utxos.mjs | Prepare Treasury funding and collateral |
| preprod-test-deployment.mjs | Reconstruct the reference deployment configuration |
| initialize-preprod-registries.mjs | Initialize and verify institutional Registries |
| verify-preprod-registry.mjs | Inspect the confirmed Police Registry |
| test-preprod-evidence-lifecycle.mjs | Execute and verify the Evidence lifecycle |
| verify-preprod-integration.mjs | Verify evaluator and signature integration |

The scripts are located in:

```text
packages/blockchain-sdk/scripts/
```

The reference deployment scripts contain historical transaction references and depend on the original temporary test identities.

They are not a general-purpose institutional deployment framework.

Do not rerun transaction-submitting scripts without reviewing their configuration and existing blockchain state.

## 15. Repository Milestone

Cardano Preprod E2E testing and transaction builder hardening were committed under:

```text
1141d54
```

The implementation was merged into the main branch through Pull Request #28.

[View Pull Request #28](https://github.com/CoinCeylon/EviTrace/pull/28)

## 16. Remaining Verification Requirements

The successful prototype testing does not establish production readiness.

Outstanding requirements include:

- Actual 1AM browser-wallet multi-party signing.
- Application-level end-to-end integration.
- Deployment using actual participating institutional wallet identities.
- Integration testing with both Police institutions.
- Persistent UTxO reservation and reconciliation.
- Formal shared commitment protocol interoperability.
- Additional negative on-chain authorization coverage.
- Network-specific Scalus cost model verification.
- Provider migration readiness.
- Independent Smart Contract security review.
- Midnight and cross-chain integration testing.

## 17. Conclusion

The tested Cardano blockchain layer successfully supports the planned positive evidence chain-of-custody workflow on Cardano Preprod.

The verified implementation provides a reusable foundation for integrating institutional authorization, evidence integrity commitments, custody transfers, examiner assignment, and examination reporting into the EviTrace applications.