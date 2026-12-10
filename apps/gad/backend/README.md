# EviTrace - Government Analyst Department (GAD)

Five-role GAD research prototype within the EviTrace npm monorepo.

## Roles

- GAD Officer
- Examiner
- Supervisor
- IT Administrator
- Treasurer

Authorized recipients can access issued reports.

## Requirements

- Git
- Node.js >= 22.13 (tested with 24.19.0)
- npm (tested with 11.17.0)
- Docker Desktop with Docker Compose
- PostgreSQL 16

## Dependency installation

Run from the repository root:

```powershell
npm ci
npm run build --workspace @evitrace/gad-frontend
```

Use the shared root package-lock.json.

Do not create a separate backend lockfile or install
dependencies using --force or --legacy-peer-deps.

## PostgreSQL setup

From the repository root:

```powershell
Set-Location apps/gad/backend
docker compose up -d --wait
```

The local demo PostgreSQL service uses port 5543.

If another GAD PostgreSQL container is already using
this port, reuse the intended local database service
instead of starting a conflicting container.

Create a dedicated local demonstration database once:

```powershell
docker compose exec -T db psql -U gad -d postgres -c "CREATE DATABASE gad_local_demo;"
```

## Run the application

From apps/gad/backend:

```powershell
$env:DATABASE_URL = 'postgresql://gad:<password>@127.0.0.1:5543/gad_local_demo'
$env:GAD_DATA_DIR = "$env:LOCALAPPDATA\EviTrace\gad-local-demo"
$env:GAD_PORT = '5174'
$env:GAD_DEMO_PASSWORD = '<local-demo-password>'
$env:GAD_TREASURER_PASSWORD = '<local-demo-password>'
node server.mjs
```

Replace placeholders with the local Compose database
password and locally chosen demonstration passwords.

Open http://127.0.0.1:5174.

Health endpoint:

http://127.0.0.1:5174/api/v1/health

## Demo accounts

- GAD-OFFICER-01
- GAD-EXAMINER-01
- GAD-SUPERVISOR-01
- GAD-ADMIN-01
- GAD-TREASURER-01

Use the configured local demonstration passwords.

## Automated tests

Run from the repository root.

SQLite:

```powershell
Remove-Item Env:GAD_TEST_DATABASE_URL -ErrorAction SilentlyContinue
npm run test --workspace @evitrace/gad-backend
```

PostgreSQL:

```powershell
$env:GAD_TEST_DATABASE_URL = 'postgresql://gad:<password>@127.0.0.1:5543/postgres'
npm run test --workspace @evitrace/gad-backend
Remove-Item Env:GAD_TEST_DATABASE_URL
```

The PostgreSQL test suite creates isolated temporary
test databases. Use a local test database server with
the required database creation permissions.

Build all available workspaces:

```powershell
npm run build --workspaces --if-present
```

## Previous baseline validation results

- Clean npm ci installation: passed
- GAD frontend build: passed
- SQLite tests: 3/3 passed
- PostgreSQL tests: 3/3 passed
- All five available workspace builds: passed
- PostgreSQL runtime health check: passed
- Existing dependency versions changed at matching
  lockfile paths: zero

## Current limitations

This application is a research and demonstration prototype.

- Real 1AM Beta wallet connectivity is implemented for read-only testing. Cryptographic ownership verification and permanent wallet binding remain pending.
- Wallet authorizations are simulated.
- Cardano transactions, fees and confirmations are simulated.
- Police B external transfer and attachment endpoints
  require integration before replacing the previous API.
- Previous Prisma database records have not been migrated.
- Oversight Authority interoperability is pending.
- Shared blockchain dependency audit findings remain.

The existing Police-GAD workflow documents are preserved
under apps/gad/docs.

This version must not be deployed for real legal evidence
processing without further integration and security review.

## Security

Never commit database contents, private keys, wallet
credentials, session tokens, generated evidence, reports,
or local environment files.

Only use fictional evidence and demonstration accounts.

See README-FIVE-ROLE-WALLET.md for additional workflow details.

## Real 1AM Beta wallet connectivity

The GAD Officer, Examiner, Supervisor and Treasurer can
access Wallet transactions > Wallet connection.

Install the official 1AM Beta browser extension and
configure Cardano Preprod and Midnight Preprod.

Installation:
https://1am.xyz/install-beta

The GAD frontend uses the shared @evitrace/wallet-sdk
workspace and vite-plugin-node-polyfills 0.28.0.

The frontend prebuild script automatically builds the
Wallet SDK before compiling the GAD application.

Supported functionality:

- Cardano public address, ADA balance and UTxO retrieval.
- Midnight public address, token balances and DUST retrieval.
- Authenticated POST /api/v1/wallet/connect.
- Basic wallet address format and network claim validation.
- Operational role access restrictions.
- Temporary frontend wallet information.
- Connection failure handling and a 60-second timeout.

Separate Examiner and Supervisor wallets were manually
tested using independent Microsoft Edge profiles.

The backend connection response deliberately returns
ownershipVerified: false. Public wallet information
is not permanently associated with GAD accounts.

Cardano network ID 0 identifies a testnet but does not
independently establish Preprod.

The timeout stops the frontend from waiting but cannot
cancel an outstanding browser extension request.

Actual transaction signing, blockchain confirmations,
wallet ownership binding and smart contract execution
remain unimplemented. Existing transaction authorizations
and fees are simulated.

## Wallet integration tests

Run from the repository root:

    npm ci
    npm run build -w @evitrace/gad-frontend
    npm run test -w @evitrace/gad-frontend
    npm run test -w @evitrace/gad-backend

The frontend suite contains four timeout tests.

The backend suite contains four test groups, including
15 authentication, authorization and input-validation
checks for the wallet connection endpoint.

The backend tests support both SQLite and PostgreSQL.

## Wallet integration validation checkpoint

Tested against main commit 80760ca:

- Clean npm installation: passed.
- Automatic Wallet SDK build: passed.
- Frontend timeout tests: 4/4 passed.
- SQLite backend test groups: 4/4 passed.
- PostgreSQL backend test groups: 4/4 passed.
- Wallet API checks: 15/15 passed on both databases.
- Blockchain SDK tests: 122/122 passed.
- All five available workspace builds: passed.
- Added lockfile entries: 87.
- Removed lockfile entries: 0.
- Existing versions changed at matching paths: 0.

Known dependency and build limitations:

- Audit reported 6 low, 16 moderate and 3 high findings.
- The lazy-loaded wallet bundle is approximately 6.25 MB
  before gzip compression.
- vm-browserify produces a direct eval warning.
- GAD frontend uses skipLibCheck because of third-party
  TypeScript declaration inconsistencies.

These limitations require further review before production
deployment. Use testnet wallets and fictional evidence only.
