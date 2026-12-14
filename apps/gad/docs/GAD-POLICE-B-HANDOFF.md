# Police B / GAD handoff compatibility (proposed)

Reviewed Police B archive commit `d7447729acbf10c5e61a3c53bfa0bae9c9329046`. This is source review, not a running Police B test. No Police B source is changed. No network endpoint is enabled by this patch.

## Existing Police B contract

- `src/app.ts` mounts `/api/evidence`, and incorrectly mounts `api/blockchain` without its leading slash.
- `POST /api/evidence/:id/transfer/initiate`: `to_institution`, `officer_name`, optional `recorded_condition`; returns local evidence/event. This does not prove Cardano transfer.
- Intended `POST /api/blockchain/evidence/:id/transfer/initiate`: `officer_key_hash`, `recipient_institution_id`, optional `event_id`; prepares unsigned transaction, stores an EVENT opening and expected state.
- Intended transaction endpoints: GET `/api/blockchain/transactions/:operationId`; POST `.../witnesses`, `.../submit`, `.../reconcile`. These are not authenticated handoff endpoints. Do not call them from GAD to mutate Police B state.
- `commitmentService.ts` stores salt and flat payload in `commitment_openings`. Its `canonicalJson` joins sorted object entries without surrounding braces. The compatible verifier deliberately reproduces that encoding for these flat payloads only. Confirm this protocol with the team; if the sender changes encoding, agree a new version rather than guessing.

## Proposed request (must be approved by both developers)

Use a mutually authenticated private TLS connection, an endpoint agreed by both developers, and a distinct randomly generated 32-byte institutional handoff HMAC key provisioned securely outside Git. Never reuse the development event-signing fallback. This patch supplies an internal receiver, not an HTTP listener. Suggested HTTP binding: POST `/integration/v1/police-b/handoffs`, raw UTF-8 JSON bytes (max 800000 bytes), `X-EviTrace-Timestamp` as decimal Unix milliseconds, `X-EviTrace-Signature` as lower-case hex. The exact header names and route are proposals, not existing Police B APIs.

Compute HMAC-SHA256 with the shared key over `UTF8("EviTrace/PoliceB/GAD/handoff/v1\0") || UTF8(decimal timestamp) || 0x00 || raw JSON bytes`. Validate timestamp within five minutes, then authenticate the exact bytes before decoding. Retries may use a fresh timestamp/signature but must retain the same committed transfer ID and attachment IDs. Do not log bodies, salts, credentials or private metadata. Rate limiting, key rotation, HTTP transport and durable external acknowledgments are future integration tasks.

Request shape (illustrative placeholders, not an executable request):

```json
{
  "assetUnit": "<120 lower-case hex characters>",
  "evidenceRef": {"transactionId": "<64 hex>", "outputIndex": 0},
  "attachments": [{"id": "FILE-1", "sha256": "<64 hex>", "base64": "<file bytes>"}],
  "openings": {
    "evidence": {"salt": "<64 hex>", "payload": {"evidence_id": "EV-1", "file_hash": "<64 hex>", "evidence_type": "sample", "seal_ref": "SEAL-1"}},
    "caseLink": {"salt": "<64 hex>", "payload": {"case_id": "CASE-1", "evidence_id": "EV-1", "seed_tx_hash": "<64 hex>", "seed_output_index": 0}},
    "event": {"salt": "<64 hex>", "payload": {"event_id": "EVT-1", "event_type": "TRANSFER_INITIATED", "evidence_id": "EV-1", "from_institution": "police-b", "to_institution": "gad"}}
  }
}
```

Source domains: `evitrace:evidence:v1`, `evitrace:case-link:v1`, `evitrace:event:v1`. Police B must supply the exact original registration openings, potentially obtained from Police A, plus the exact latest transfer event opening. This adapter intentionally rejects null event IDs, null seals, unsupported commitment versions, unbound extra files and changed openings. For empty committed file_hash use zero attachments; otherwise supply exactly one attachment (up to 512 KiB), verified against the committed hash. A physical seal observation remains a separate officer action.

## Internal wiring

`createPoliceBHandoffReceiver` requires explicit approvedProtocol and approvedSharedDeployment flags, a persistent GAD instance, trusted deployment, current evidence and confirmed transaction readers, confirmation threshold, and secret. For actual provider use compose the existing `fetchEvidenceState(provider,deployment,fromAssetUnit(assetUnit))` and `createBlockfrostObserver({projectId}).observeTransaction` after validating the shared configuration. Do not pass any callbacks, flags, provider or deployment from HTTP clients. No runtime activation is part of this patch.

The receiver derives transferId from the committed event ID, independently checks the exact current and confirmed Cardano NFT output, verifies all three openings against the current datum, rechecks state and calls the existing encrypted transactional ingress. Result `{transferId,status}` records receipt pending inspection, not acceptance. Existing ingress persists the normalized envelope only; retention of original opening material and full case/evidence metadata for later audit needs a separately agreed encrypted schema. Retrying after the chain has advanced can fail closed rather than return the previous result. Existing outbox records decisions with stable event IDs; agree a separate authenticated pull/ack or delivery endpoint with Police B. Never mark delivered based only on transport success. Acceptance requires finalized custody; rejection remains off-chain and does not spend ADA. Report delivery remains blocked pending hybrid authorization.

## Police B developer changes required

1. Fix the missing leading slash in the blockchain router mount and SQL syntax in `config/initDb.ts` (`OIF NOT EXIST`, `VERCHAR`, incomplete `REFERENCES`, comma before CHECK, nullable signed CBOR until witnesses). Check migrations for existing databases.
2. In `transferController.ts`, use the same checked-out client for BEGIN, row locks, writes, COMMIT and ROLLBACK. Correct received event type and ensure off-chain events do not imply confirmed custody.
3. Add authentication and role authorization to routes; remove predictable default signing secret. Do not expose raw DB rows, server file paths or arbitrary transaction CBOR to unauthenticated clients.
4. Verify reconciled output belongs to the expected transaction and datum, enforce agreed confirmations and reject failed execution. Share a unique non-null transfer event ID and immutable evidence/transfer commitment openings through authenticated transport, never over public endpoints.
5. Agree the request above or provide an equivalent versioned protocol, plus authenticated decision notifications/acknowledgment. Test against shared Preprod deployment with synthetic data.

The original SDK functions are available. These are application-level interoperability gaps. Midnight is not needed to test the proposed Cardano handoff; final private authorization still needs the Midnight SDK.
