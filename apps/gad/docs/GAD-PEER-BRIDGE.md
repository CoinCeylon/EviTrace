# GAD peer bridge for staging

Base GAD 2dfb1af. Police route reference 4fcc8e9. Only GAD changes. This adapter does not deploy a server or sign a transaction. Use synthetic data. Keep the bridge off until the team replaces the two shared keys shown in chat and confirms the destination and protocol.

## Local checks

From the repository root with Node 24, run these commands.

```sh
node --test apps/gad/backend/test-peer-bridge.mjs
npm ci --ignore-scripts --no-audit --no-fund
npm run build -w @evitrace/blockchain-sdk
npm test -w @evitrace/gad-backend
```

The full build needs the repository's tsconfig.base.json and blockchain/cardano/plutus.json. The four bridge tests use local HTTP, in-memory SQLite and fake outbound responses. No external account is required.

## Hosted configuration

Use the existing cardano-cloud-main entrypoint and the prerequisites in GAD-CARDANO-ONLY-HOSTING.md. Keep the existing HMAC and Blockfrost secrets separate from every API key. Use a persistent disk and one service instance. Never put secrets in the frontend, Git or command history.

| Environment variable | Purpose |
|---|---|
| GAD_ENABLE_PEER_BRIDGE | Set to 1 to register the new routes. Off by default. |
| INTER_INSTITUTION_API_KEY | Rotated shared peer key, 24–256 visible ASCII characters. Use a random 32-byte hex value. |
| OVERSIGHT_API_KEY | Optional separate random key. Omission denies audit access. |
| GAD_AUDIT_TRANSFER_IDS | Comma-separated approved event IDs. Empty by default. |
| POLICE_B_API_URL | Operator-confirmed Police B HTTPS origin without trailing slash, required for dispatch. |
| GAD_PUSH_ONCE | Optional startup request, receipt/EVENT_ID or report/EVENT_ID. Leave unset for ordinary use. |

## Receiving and verifying

Police B must set INSTITUTION_ID to POLICE_B and set GAD_API_URL to the GAD origin. Confirm the address registered in its institutions table. A shared key cannot independently establish which police application sent a request. Direct Police A custody is outside the approved Police B workflow.

1. POST /api/inter-institution/transfers/notify accepts the Police B evidence and transfer_event shape with X-Api-Key and X-Institution-Id. HTTP 202 means a digest was recorded. The database retains event and raw-body hashes and a timestamp only. An identical retry is safe. A changed body for the same event returns 409. No receipt, inbox item or custody change occurs. Monitor notice counts locally in gad_peer_notices. There is no automatic retrieval of missing proofs.
2. Police B must separately send the complete signed POST /integration/v1/transfers for the same event. See GAD-POLICE-B-HANDOFF.md and GAD-CARDANO-ONLY-HOSTING.md. The ordinary police notification does not provide commitment openings, the complete output reference or file bytes. Agree on the commitment encoding and validate against the shared deployment first. A verified handoff works independently of notice delivery. Only this step binds the evidence ID inside encrypted ingress. Older records require successful re-verification to acquire that binding.
3. Check AWAITING_ACCEPTANCE before any decision. Operational signing remains disabled in hosted staging. A decision requires the existing authorized workflow. Never synthesize an accepted state.

## Returning decisions and reports

Dispatch is opt-in at startup and needs the existing approved Police B transport enabled. Remove GAD_PUSH_ONCE after the requested run. If a prerequisite fails before reservation, leaving it configured retries on the next restart. Use only one delivery channel per event. The HMAC outbox remains independent.

The adapter calls GET /api/inter-institution/evidence/:id first and checks Police B identity, asset, most recent transfer and status. A finalized pending ACCEPTED decision can post to /api/inter-institution/transfers/acknowledge only while the police record is IN_TRANSIT. Rejection stays on the authenticated pull channel. Never post rejection to the police acknowledgement route, which sets TRANSFERRED_CONFIRMED.

For reports, require TRANSFERRED_CONFIRMED and explicit GAD_POLICE_B_REPORT_IDS approval. The existing release service verifies signatures, chain state and report integrity. POST /api/inter-institution/reports sends hashes, salt, institution, evidence and transaction IDs. No PDF, examiner identity or summary is sent. The receiver also needs the transfer ID, version and GAD commitment scheme to verify the PDF independently via the existing authorized package route.

The SQLite gad_peer_dispatch table reserves a token before POST. DELIVERED means the expected response matched. UNCERTAIN includes interruptions or an unexpected response. Check the remote event or report with Police B before any manual reconciliation. No automatic POST retry or reset is provided. Remote reads and writes are separate, so production needs atomic remote preconditions and idempotency.

## Oversight

GET /api/oversight/evidence and GET /api/oversight/evidence/:id/audit require X-Oversight-Key and use only allowlisted verified transfer IDs. The view includes evidence ID, asset, transfer, verified time and local receipt status. It excludes sensitive documents, openings, personal details and transaction history. This is a limited audit view. Agree on broader disclosure before adding further fields. No Oversight client or Police deployment is included.
