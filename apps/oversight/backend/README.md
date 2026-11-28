# EviTrace Oversight backend

The Oversight backend is an independent read-only monitoring and auditing
application for institutional evidence activity. It does not own or modify
Police A, Police B or GAD evidence records.

## Database setup

Create a local environment file:

```powershell
Copy-Item .env.example .env
```

Set `DATABASE_URL` to the local `evitrace_oversight` database. Do not commit
`.env` or database credentials.

From the repository root:

```powershell
npm run prisma:validate -w @evitrace/oversight-backend
npm run prisma:generate -w @evitrace/oversight-backend
npm run build -w @evitrace/oversight-backend
```

Migration creation and application are intentionally manual:

```powershell
npm.cmd exec --workspace=@evitrace/oversight-backend -- prisma migrate dev --config=prisma7.config.ts --name extend_oversight_models
npm.cmd exec --workspace=@evitrace/oversight-backend -- prisma migrate deploy --config=prisma7.config.ts
```

## Demonstration data

The seed is fictional and idempotent:

```powershell
npm run db:seed -w @evitrace/oversight-backend
```

It creates:

- POLICE-A, POLICE-B and GAD institution records with UNKNOWN connectivity.
- EV-001 and its complete registration, transfer, receipt, examination and report lifecycle.
- EV-002: a transfer that remains without a GAD acknowledgement.
- EV-003: a tampered event with an invalid signature fixture.
- Dedicated fictional Ed25519 public keys and actual event signatures.

The seed implementation never persists private keys. It does not create
real-person or real-institution data, fake blockchain transactions,
confirmed commitments, successful verification records or a default admin.

Every demonstration row is marked with `isDemo: true` where applicable.
Institution and institution-key records also carry `isDemo: true`.

Repeated execution is safe:

- A complete EV-001 lifecycle causes the seed to stop without regenerating
  keys or updating existing demo records.
- Initialization is one Prisma transaction. Institution keys, evidence,
  events and transfers are committed together or rolled back together.
- Existing demo records are never regenerated or overwritten.
- Existing genuine institution or evidence records are preserved.
- Partial EV-001 or partial demo state causes the seed to stop rather than
  attempting to repair the dataset.

## Canonical event format

Demonstration events use a provisional, documented JSON representation:

1. Convert objects to recursively sorted key/value pairs.
2. Preserve array order.
3. Serialize with JSON-compatible values.
4. SHA-256 hash the canonical JSON bytes.
5. Sign the resulting 64-character lowercase hexadecimal hash using Ed25519.

Canonical payload fields include event ID, evidence ID, event type,
institution, actor reference, timestamp, sequence number and previous event
hash. Consecutive hashes form an in-database event chain.

This format is Oversight-owned demonstration data, not an approved
cross-team integration contract.

## Verification limitations

The schema distinguishes source-reported values from independently verified
findings. Seeded signatures are cryptographic fixtures, but no seed-time
verification result is automatically claimed. Cardano fields remain null,
pending or unavailable. Live institutional signatures and commitments require
future public-key distribution and blockchain integration work.

## Prisma table mappings

The schema maps each Prisma model to the corresponding table:

| Prisma model | PostgreSQL table |
|---|---|
| Institution | institutions |
| User | users |
| OversightAuditLog | oversight_audit_logs |
| InstitutionKey | institution_keys |
| EvidenceIndex | evidence_indexes |
| EventIndex | event_indexes |
| TransferIndex | transfer_indexes |
| BlockchainVerification | blockchain_verifications |
| SignatureVerification | signature_verifications |
| Alert | alerts |
| AlertReview | alert_reviews |
| OversightReport | oversight_reports |

## Database-backed dashboard API

`GET /api/dashboard` returns database-backed statistics, institution records,
recent evidence events and alert summary counts.

The endpoint is local-only during development and has no authentication.
It must not be exposed as a production-ready or access-controlled API.

Response groups include:

- `statistics`: database counts and verification-check totals/by result
- `institutions`: stored institution status and latest recorded event time
- `recentActivity`: latest ten evidence events
- `alerts`: open alert counts grouped by severity and status
- `limitations`: explicit status disclaimers
- `generatedAt`: API response timestamp

This endpoint does not live-check institutions or blockchains and does not
claim signatures or evidence are verified. Automatic alert detection is not
implemented.

## Institution monitoring API

The institution endpoints are development-only and local-only:

- `GET /api/institutions`
- `GET /api/institutions/:institutionId`
- `GET /api/institutions/:institutionId/activity`

The activity endpoint accepts:

- `page`, default `1`
- `pageSize`, default `20`, maximum `100`
- `eventType`
- `dateFrom`
- `dateTo`

Institution counts are:

- Registered evidence: evidence whose registering institution is the institution.
- Recorded current custodian: evidence whose current custodian is the institution.
- Custody events: events recorded by that institution.
- Incoming/outgoing transfers: transfer receiving/sending institution.
- Open alerts: alerts not resolved and assigned to an open status.

Stored `ONLINE`, `OFFLINE` and `UNKNOWN` values are database records. They do
not establish that a live institution API is reachable. Public-key summaries
contain no private key material and do not claim independent verification.

## Evidence tracking API

The evidence endpoints are read-only, local-only development endpoints:

- `GET /api/evidence`
- `GET /api/evidence/:evidenceId`
- `GET /api/evidence/:evidenceId/timeline`

Evidence directory query parameters:

- `evidenceId`
- `caseId`
- `search`
- `evidenceType`
- `registeringInstitution`
- `currentCustodian`
- `workflowStatus`
- `dateFrom`
- `dateTo`
- `page`
- `pageSize` (maximum 100)

Evidence timelines are ordered by timestamp, retained source sequence number
and event ID. Source-reported workflow, custody, signatures and hashes are not
independent verification results.

EV-002 may show an awaiting-receipt transfer without a receipt verdict.
EV-003 may show signature presence without a valid/invalid signature finding.
No evidence endpoint exposes canonical payload fields or private signing keys.

## Custody audit API

`GET /api/custody-audit/:evidenceId` performs read-only local hash and custody
audit calculations. It does not store audit results or create alerts.

The event canonical format is the same provisional JSON format used by the
demonstration seed:

1. Recursively sort object keys.
2. Serialize arrays in order.
3. Include the event ID, evidence ID, event type, institution IDs, timestamp,
   source sequence number and previous event hash.
4. SHA-256 hash the UTF-8 canonical JSON.
5. Compare the reconstructed digest to the stored 64-character hexadecimal hash.

The audit validates source sequence, registration, transfers, receipts,
examination/report workflow, individual event hashes and previous-hash links.
Signature validity and blockchain confirmation are always unavailable in this
task unless independently implemented elsewhere. Local consistency does not
establish evidence authenticity or physical custody.

## Transfer monitoring API

The read-only transfer endpoints are local-only development APIs:

- `GET /api/transfers`
- `GET /api/transfers/summary`
- `GET /api/transfers/:transferId`

The directory supports transfer ID, evidence ID, sender, receiver, source
status, initiation date range and acknowledgement availability filters.

The summary maps `ACCEPTED` separately and maps `INITIATED`, `SUBMITTED` and
`AWAITING_RECEIPT` to pending. Rejected, failed and cancelled statuses are
separate. Awaiting acknowledgement means a pending status with no receipt event
or acknowledgement timestamp.

`TRANSFER_ACK_TIMEOUT_HOURS` controls demonstration overdue detection. It
defaults to 24 hours and is not an institutional or legal deadline.

## Digital signature verification API

- `GET /api/signatures/keys`
- `GET /api/signatures/evidence/:evidenceId`
- `GET /api/signatures/events/:eventId`

Seed public keys are PEM-encoded Ed25519 SubjectPublicKeyInfo keys. Seed
signatures are base64-encoded Ed25519 signatures. The seed signs the UTF-8
bytes of the lowercase 64-character hexadecimal SHA-256 canonical-event digest,
not raw digest bytes and not a separately serialized signature envelope.

Verification reconstructs the existing canonical payload, verifies indexed
fields, validates key association and key status at the event timestamp, then
uses `crypto.verify(null, signedBytes, publicKey, signatureBytes)`.

Public-key fingerprints are SHA-256 hashes of DER SubjectPublicKeyInfo
encoding. Fingerprints and public-key metadata do not establish real-world
institutional identity.

## Cardano blockchain monitoring

- `GET /api/blockchain/status`
- `GET /api/blockchain/transactions`
- `GET /api/blockchain/evidence/:evidenceId`
- `GET /api/blockchain/events/:eventId`

Server configuration:

- `CARDANO_NETWORK=preprod`
- `BLOCKCHAIN_PROVIDER=blockfrost`
- `BLOCKFROST_PROJECT_ID=<server-secret>`
- `BLOCKFROST_API_URL=<approved-endpoint>`

The Blockfrost project ID is server-only. The approved endpoint allowlist
currently permits the official Cardano Preprod Blockfrost API only.

The repository has placeholder Aiken validators and no finalized EviTrace
commitment protocol, contract address or commitment location. Therefore
transaction existence, if configured, is displayed separately from commitment
verification. No Cardano transaction reference is seeded or fabricated.

Transfer details expose initiation and receipt event references, signatures as
presence indicators only, and Cardano references only as availability data.
They do not expose stored signature values or canonical payload content.

## Alert and incident management

- `GET /api/alerts`
- `GET /api/alerts/summary`
- `GET /api/alerts/:alertId`
- `GET /api/alerts/scan-preview`
- `POST /api/alerts/scan`

Detection preview is read-only and processes synthetic demo evidence only.
Persistence is disabled unless `ALERT_PERSISTENCE_ENABLED=true` is set in the
server environment. The POST route is loopback-only, requires an explicit
synthetic-persistence confirmation, and rejects unexpected origins.

Alert identities are deterministic SHA-256-derived primary keys derived from
category, evidence, event, transfer and institution references. Repeated
calculations therefore do not create duplicate logical alert rows. Existing
reviewed or resolved alerts are not rewritten or resolved automatically.

No POST alert operation was executed during implementation. Manual execution
requires a reviewed configuration change and explicit user action.

## Authentication and authorization

Oversight uses Node.js scrypt password hashes encoded as
`scrypt$cost$r$p$salt$derived-key`. Sessions use cryptographically random
HttpOnly cookies and short in-memory session records. Login and logout require
allowed frontend origins; mutation requests also require a CSRF token.

The login endpoints are:

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

User management:

- `GET /api/users`
- `GET /api/users/:userId`
- `POST /api/users`
- `PATCH /api/users/:userId`

Audit logs:

- `GET /api/audit-logs`

Administrator bootstrap is manual and must not be run automatically:

```powershell
npm run bootstrap-admin -w @evitrace/oversight-backend
```

The bootstrap prompt creates no account if a matching email already exists.
It must be performed manually with an at-least-12-character temporary password.

Existing sessions are in-memory and expire after 8 hours. They are invalidated
by logout, user deactivation or role changes. Restarting the server invalidates
all sessions. Production durable sessions and CSRF secrets require an external
session store or a reviewed schema/dependency change.

## Oversight reports

Report endpoints are authenticated and read-only:

- `GET /api/reports/types`
- `GET /api/reports/evidence/:evidenceId`
- `GET /api/reports/custody/:evidenceId`
- `GET /api/reports/incidents/:alertId`
- `GET /api/reports/institutions/:institutionId`
- `GET /api/reports/blockchain/:evidenceId`
- `GET /api/reports/summary`

Reports combine existing custody, signature, transfer, alert and blockchain
service results. They do not persist report records or PDF files. Browser
printing uses the frontend print stylesheet and requires selecting Save as PDF.

Report metadata includes a transient `EVR-` reference, UTC generation time,
authenticated officer identity, report format version and a SHA-256 digest of
a canonical report-data snapshot. The digest is not a signature and is not a
digest of exported PDF bytes.
