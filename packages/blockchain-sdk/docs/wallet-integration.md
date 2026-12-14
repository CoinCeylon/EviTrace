# EviTrace Wallet Integration Guide

## 1. Overview

EviTrace uses independent Cardano wallet identities to authorize institutional operations through multi-party transaction signing.

The Blockchain SDK is wallet-independent. It constructs unsigned transactions, identifies required signers, verifies cryptographic signatures, merges compatible partial witnesses, and submits completed transactions.

Wallet connection, user approval, private key management, and institutional Treasury signing remain the responsibility of the integrating applications.

## 2. Wallet Technology

The intended browser wallet for the EviTrace prototype is 1AM Wallet.

The Cardano integration uses the wallet's CIP-30-compatible interface where supported.

The verified Preprod end-to-end tests used temporary MeshWallet identities.

Actual 1AM partial signing compatibility with the complete EviTrace transaction workflow must be independently verified before application deployment.

## 3. Institutional Wallet Roles

Each institution maintains separate wallet identities according to its operational requirements.

| Role | Responsibility |
|---|---|
| Administrator | Registry initialization and supervisor replacement |
| Treasury | Transaction funding, collateral, and institutional authorization |
| Supervisor | Approval of institutional evidence operations |
| Officer | Initiation and authorization of operational transactions |
| Examiner | Authorization of assigned examination reports |
| Oversight user | Read-only verification and application-level audit access |

Operational roles must be associated with authenticated application accounts.

A wallet signature proves control of the corresponding cryptographic signing key. It does not independently establish institutional employment, professional qualifications, or legal authority.

## 4. Wallet Ownership and Responsibility

Each application development team is responsible for creating, funding, managing, and integrating its institutional wallets.

The shared Blockchain SDK does not own or control institutional Treasury wallets.

The blockchain development team requires only public information for deployment coordination:

- Wallet addresses.
- Payment verification key hashes.
- Registry seed UTxO references.
- Relevant institutional configuration.

Institutional wallet mnemonics and private keys must never be shared between development teams.

## 5. Connect the Cardano Wallet

The following example illustrates browser-side 1AM Cardano wallet discovery and connection.

```typescript
const walletProvider = window.cardano?.["1am"];

if (!walletProvider) {
    throw new Error("1AM Cardano wallet is unavailable");
}

const walletApi = await walletProvider.enable();
```

The integrating frontend must provide appropriate TypeScript declarations for the injected browser wallet interface.

Wallet discovery identifiers and supported API methods should be verified against the installed wallet version.

The user must explicitly approve wallet connection through the wallet interface.

## 6. Verify the Connected Network

```typescript
const networkId = await walletApi.getNetworkId();

if (networkId !== 0) {
    throw new Error("A Cardano testnet wallet is required");
}
```

Cardano network ID zero indicates a testnet network.

It does not independently distinguish Preprod from Preview.

The application must additionally ensure that the wallet is configured for Cardano Preprod before constructing or approving transactions.

The backend blockchain provider must use the same network.

## 7. Resolve the Connected Wallet Identity

CIP-30 wallet addresses may be returned as hexadecimal address bytes.

Convert the returned address into an appropriate Cardano address representation before resolving its payment key hash.

```typescript
import {
    Address,
} from "@meshsdk/core-cst";

import {
    resolvePaymentKeyHash,
} from "@meshsdk/core";

const addressHex = await walletApi.getChangeAddress();

const parsedAddress = Address.fromBytes(addressHex);

const walletAddress = parsedAddress.toBech32();

const paymentKeyHash =
    resolvePaymentKeyHash(walletAddress);
```

The example illustrates the expected address conversion approach. Verify the concrete address conversion method against the installed Mesh SDK declarations.

The payment key hash should be associated with the authenticated application user.

Do not use the staking key hash as the institutional signing identity.

A wallet may control multiple payment addresses. The application must ensure that the selected signing identity corresponds to the key required by the transaction.

## 8. Authenticate Wallet Ownership

Connecting a wallet and receiving its public address is insufficient to prove that an authenticated application user controls the expected signing key.

Applications should implement a wallet ownership verification procedure using a server-generated challenge and a supported wallet data-signing mechanism.

The challenge should include:

- A cryptographically random nonce.
- Application or domain identifier.
- Authenticated user identifier.
- Expiration time.
- Intended signing purpose.

Verify the resulting signature on the backend.

Prevent challenge replay and unauthorized wallet reassignment.

Wallet ownership verification is an application-level requirement and is not implemented by the Cardano Blockchain SDK.

## 9. Transaction Authorization Requirements

| Operation | Required wallet signatures |
|---|---|
| Initialize Supervisor Registry | Administrator + Treasury |
| Replace Supervisor | Administrator + Treasury |
| Register Evidence | Police Officer + Current Supervisor + Treasury |
| Initiate Custody Transfer | Current Institution Officer + Current Supervisor + Treasury |
| Accept Custody Transfer | Recipient Officer + Current Supervisor + Treasury |
| Assign Examiner | GAD Officer + Current Supervisor + Treasury |
| Record Report | Assigned Examiner + Current Supervisor + Treasury |

The current Supervisor must be resolved from the genuine on-chain Registry state.

Application-level cached role assignments must not be treated as the authoritative on-chain Supervisor configuration.

## 10. Partial Transaction Signing

The backend constructs an unsigned Cardano transaction using the Blockchain SDK.

Each required wallet independently signs the same transaction body.

A CIP-30-compatible partial signing request follows this general structure:

```typescript
const partialWitness = await walletApi.signTx(
    unsignedTx,
    true
);
```

The second parameter enables partial signing.

The expected result is a hexadecimal CBOR-encoded transaction witness set.

The application should transmit the partial witness set to the backend together with the corresponding application transaction identifier.

Do not transmit private keys or wallet mnemonics.

Support for this operation has been communicated by the 1AM development team, but complete compatibility with EviTrace's script transactions remains to be verified.

## 11. Multi-Party Signing Workflow

```mermaid
sequenceDiagram
    participant BE as Application Backend
    participant O as Officer Wallet
    participant S as Supervisor Wallet
    participant T as Treasury Wallet
    participant SDK as Blockchain SDK

    BE->>SDK: Construct unsigned transaction
    SDK-->>BE: Unsigned CBOR and required signers

    BE->>O: Request transaction approval
    O-->>BE: Partial witness

    BE->>S: Request transaction approval
    S-->>BE: Partial witness

    BE->>T: Request Treasury approval
    T-->>BE: Partial witness

    BE->>SDK: Merge and verify witnesses
    SDK-->>BE: Completed transaction
```

All signing requests must reference the same original unsigned transaction.

The signing order is not inherently required to follow the order shown above.

Applications may collect signatures sequentially or independently, subject to their institutional approval policies.

## 12. Preserve the Original Transaction Body

The backend must calculate and persist the transaction body hash before requesting wallet signatures.

```typescript
import {
    getTransactionBodyHash,
} from "@evitrace/blockchain-sdk";

const transactionId =
    getTransactionBodyHash(unsignedTx);
```

Persist the original unsigned transaction CBOR and the expected transaction identifier.

Changes to the following transaction body components invalidate previously collected signatures:

- Transaction inputs.
- Transaction outputs.
- Transaction fees.
- Required signer hashes.
- Minting operations.
- Validity intervals.
- Reference inputs.
- Script data hash.

If transaction reconstruction is required, collect all signatures again.

## 13. Merge and Verify Wallet Witnesses

```typescript
import {
    mergeTransactionWitnesses,
} from "@evitrace/blockchain-sdk";

const merged = await mergeTransactionWitnesses(
    originalUnsignedTx,
    [
        officerWitness,
        supervisorWitness,
        treasuryWitness,
    ]
);

console.log("Transaction ID:", merged.transactionId);
console.log("Signed by:", merged.signedBy);
console.log("Missing signers:", merged.missingSigners);

if (!merged.isComplete) {
    throw new Error("Required signatures are incomplete");
}
```

The SDK cryptographically verifies verification-key witnesses against the transaction body hash.

It rejects invalid signatures and deduplicates repeated witnesses.

The original transaction's script-related witnesses are preserved.

Applications must use the backend's stored original unsigned transaction rather than an arbitrary replacement transaction supplied by a wallet or frontend.

## 14. Verify Signing Progress

The SDK supports checking the current signature status.

```typescript
import {
    verifyRequiredSignatures,
} from "@evitrace/blockchain-sdk";

const status = await verifyRequiredSignatures(
    transactionCbor
);

console.log(status.requiredSigners);
console.log(status.signedBy);
console.log(status.missingSigners);
console.log(status.isComplete);
```

The isComplete property indicates that explicitly required signer hashes have been satisfied.

It does not independently guarantee that all Cardano ledger validation conditions have been satisfied.

## 15. Submit the Completed Transaction

```typescript
import {
    submitSignedTransaction,
} from "@evitrace/blockchain-sdk";

const submittedTransactionId =
    await submitSignedTransaction(
        provider,
        merged.transactionCbor,
        expectedTransactionId
    );
```

Submission should occur through the application backend.

The backend must verify the confirmed transaction and resulting blockchain state before completing the application operation.

## 16. Treasury Signing Architecture

The institutional Treasury is responsible for funding and authorizing transactions.

Two possible integration approaches are:

### Interactive Treasury Approval

An authorized Treasury operator reviews and signs the transaction using a compatible wallet.

Advantages:

- Explicit human approval.
- Private keys remain within the wallet.
- Easier operational control during prototype development.

Limitations:

- Requires an available Treasury operator.
- Introduces additional approval latency.

### Backend-Managed Treasury Signing

An institution manages a dedicated signing service that securely authorizes permitted transactions.

Such an implementation requires:

- Protected key storage.
- Restricted signing permissions.
- Institutional transaction policies.
- Secure audit records.
- Signing request authentication.
- Concurrency and UTxO reservation controls.
- Recovery and incident response procedures.

Automated Treasury signing is not implemented by the shared Blockchain SDK.

For the prototype, interactive Treasury approval is a possible integration strategy if compatible with the team's application requirements.

## 17. Signing Request Security

Applications should display sufficient information for each signer to understand the requested operation.

Recommended information includes:

- Operation type.
- Evidence identifier.
- Current and intended custody.
- Institutional identity.
- Expected state version.
- Relevant commitment identifiers.
- Treasury transaction cost where applicable.
- Transaction identifier.

The frontend must not silently request signatures for unexpected or unrelated transactions.

The backend should independently verify that each submitted witness corresponds to the expected transaction and authenticated institutional role.

## 18. Handle Wallet and Signing Errors

| Error | Recommended handling |
|---|---|
| Wallet unavailable | Ask the user to install or enable the supported wallet |
| Wallet connection rejected | Allow the user to reconnect voluntarily |
| Incorrect network | Request the correct Preprod configuration |
| Unexpected payment key hash | Reject the authorization request |
| User rejects signing | Keep the operation pending or cancel it |
| Missing required signatures | Request only outstanding approvals |
| Invalid witness encoding | Verify wallet API compatibility |
| Signature for another transaction | Reject the witness |
| Transaction body changed | Rebuild the signing request and collect new signatures |

Never bypass explicit wallet authorization because a user has rejected a signing request.

## 19. 1AM Compatibility Verification Checklist

Before enabling application-level blockchain operations:

- [ ] Discover the 1AM Cardano wallet.
- [ ] Establish wallet connection.
- [ ] Verify the intended Preprod network.
- [ ] Resolve the expected payment key hash.
- [ ] Authenticate wallet ownership.
- [ ] Sign an actual EviTrace unsigned script transaction.
- [ ] Confirm that partial signing returns compatible witness-set CBOR.
- [ ] Collect signatures from multiple independent wallets.
- [ ] Merge witnesses using the Blockchain SDK.
- [ ] Verify that the original transaction body remains unchanged.
- [ ] Confirm that all required signatures are present.
- [ ] Submit a valid transaction to Preprod.
- [ ] Verify its expected on-chain state.

## 20. Verified Test Reference

The existing Preprod integration scripts successfully verified independent signing with temporary MeshWallet identities.

The following MeshWallet method was used during testing:

```typescript
const witness = await wallet.signTx(
    unsignedTx,
    true,
    false
);
```

The third parameter requests a witness set rather than a full transaction in the tested MeshWallet interface.

This method signature must not be confused with the browser CIP-30 signing interface.

The complete positive Preprod workflow demonstrated successful two-wallet and three-wallet authorization, cryptographic signature verification, witness merging, and actual transaction submission.

Browser-wallet compatibility is a separate integration requirement.

## 21. Security Restrictions

- Never expose Treasury private keys to frontend applications.
- Never request wallet mnemonics through application forms.
- Never transmit private keys between institutions.
- Never sign different transaction bodies as part of the same approval workflow.
- Never accept an arbitrary replacement transaction from a frontend.
- Never interpret a wallet connection as sufficient institutional authorization.
- Never reuse signatures after rebuilding a transaction.
- Never consider successful signing equivalent to successful blockchain execution.

The shared SDK remains independent of the wallet's private key management implementation.