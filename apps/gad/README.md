# EviTrace | Government Analyst Department

Use this guide to run GAD from the EviTrace monorepo on Ubuntu or Windows with WSL2. Run the commands in Bash from the repository root. One Node process serves the built React frontend and the API.

| Goal | Start here | What you can demonstrate |
|---|---|---|
| Rehearse a case from intake to report issuance | [Local demo](#2-start-the-local-demo) | Fictional evidence, role approvals, PDF generation and simulated Cardano confirmations |
| Run the same rehearsal with PostgreSQL | [PostgreSQL](#5-optional-local-postgresql) | The same workflow with a local database container |
| Inspect the role dashboards and verify a registered 1AM wallet | [Cardano staging](#6-local-cardano-staging) | Wallet ownership and persistent staging records. This local launcher disables live submission and Police B transport. |

**For a first run, choose the local demo.** It uses SQLite and needs no Docker, Neon, Render, Blockfrost, wallet, or Police B connection. Use fictional data only. Keep both servers on loopback.

## 1. Get the code and build

Install Git, Node.js 24 and npm. The backend requires Node.js 22.13 or newer. The local SQLite sign-in check used Node.js 24.24.0 and npm 11.21.3. Use the repository's root package-lock.json. You need permission to read the repository.

For a new checkout:

```bash
mkdir -p "$HOME/Projects"
cd "$HOME/Projects"
git clone --branch feat/gad-cardano-integration \
  https://github.com/CoinCeylon/EviTrace.git EviTrace-gad-cardano
cd EviTrace-gad-cardano
```

If you already have a checkout, skip cloning. Open the project directory and check that the branch is feat/gad-cardano-integration. Save any local work before switching branches.

```bash
cd "$HOME/Projects/EviTrace-gad-cardano"
git status --short --branch
git log -1 --oneline
node --version
npm --version
npm ci --include=dev --ignore-scripts --no-audit --no-fund &&
npm run build -w @evitrace/blockchain-sdk &&
npm run build -w @evitrace/gad-frontend
```

Continue after both builds succeed. Run the frontend build again after UI edits. The server reads apps/gad/frontend/dist. No separate Vite server is needed.

## 2. Start the local demo

Use the following block in **terminal 1**. The passwords below are disposable examples for this local rehearsal only. Change them before the first run if the computer is shared. The commands set environment variables for the running process, so no .env file is required.

```bash
cd "$HOME/Projects/EviTrace-gad-cardano"
(
  umask 077
  unset DATABASE_URL GAD_POSTGRES_URL GAD_ADMIN_PASSWORD
  export GAD_MODE=local-demo
  export GAD_PORT=5173
  export GAD_DATA_DIR="$HOME/.local/share/evitrace/gad-rehearsal-sqlite"
  export GAD_DEMO_PASSWORD='DemoLocal-2026'
  export GAD_TREASURER_PASSWORD='Treasurer-Local-2026'
  node apps/gad/backend/server.mjs
)
```

Leave the terminal open. Go to **[http://127.0.0.1:5173/login](http://127.0.0.1:5173/login)**. The practice banner identifies the simulated environment.

In **terminal 2**, check the API:

```bash
curl -fsS http://127.0.0.1:5173/api/v1/health
echo
```

Expected response:

```json
{"status":"ok","database":"SQLite","mode":"local-demo","cardano":"simulated"}
```

### Local account credentials

These are application logins for a fresh database created by the example above. They do not work on Render or unlock 1AM wallets.

| Role | User ID | Example password |
|---|---|---|
| GAD Officer | GAD-OFFICER-01 | DemoLocal-2026 |
| Examiner | GAD-EXAMINER-01 | DemoLocal-2026 |
| Supervisor | GAD-SUPERVISOR-01 | DemoLocal-2026 |
| IT Administrator | GAD-ADMIN-01 | DemoLocal-2026 |
| Treasurer | GAD-TREASURER-01 | Treasurer-Local-2026 |
| Authorized recipient | RECIPIENT-A | DemoLocal-2026 |

The second Officer and Examiner accounts end in -02. RECIPIENT-B can be used to check that another recipient cannot read the same report. Sign out when changing roles or use separate browser profiles.

## 3. Rehearse the demonstration

Use TR-002 for the successful path. A fresh database also includes TR-003 with failed checks for demonstrating rejection.

1. **Officer** opens TR-002 (EV-001, USB drive), records the condition, enters SEAL-002, selects Intact, saves the inspection and accepts the evidence.
2. **Officer → Supervisor → Treasurer** open their wallet queues in order for TR-002-RECEIPT. The Officer authorizes, the Supervisor approves, and the Treasurer authorizes the fee and submits. The Treasurer then runs the separate simulated confirmation action. Assignment becomes available after confirmation.
3. **Officer** assigns GAD-EXAMINER-01. **Supervisor** approves the assignment.
4. **Examiner** starts the examination, records fictional findings in plain English and completes it. Process TR-002-EXAM and TR-002-COMPLETE through the same queue sequence with the Examiner as initiator.
5. **Examiner** generates the PDF preview, checks the findings and submits that version. **Supervisor** reviews the exact version, approves it and requests issuance.
6. **Examiner → Supervisor → Treasurer** authorize TR-002-REPORT in order. The Treasurer submits and simulates confirmation.
7. **RECIPIENT-A** checks that the issued report opens. Sign in as RECIPIENT-B to check access restrictions. The IT Administrator can demonstrate account management separately.

The local receipt, PDF and queue history demonstrate the application workflow. No external Police B delivery or on-chain transaction occurs.

## 4. Environment and restart reference

| Variable | Meaning |
|---|---|
| GAD_MODE | Use local-demo with server.mjs. The staging launcher selects its own runtime. |
| GAD_PORT | Demo HTTP port, default 5173. Change the port in the browser and health URL too. |
| GAD_DATA_DIR | Persistent demo files including keys.json. Keep the matching keys and database together when restoring a rehearsal. |
| DATABASE_URL | Unset for local SQLite. Set only for the optional local PostgreSQL demo. |
| GAD_DEMO_PASSWORD | Initial password for ordinary seeded accounts. |
| GAD_ADMIN_PASSWORD | Optional separate initial admin password. Defaults to the demo password. |
| GAD_TREASURER_PASSWORD | Required to create the Treasurer on first startup. Use 12–200 characters. |
| GAD_CARDANO_DATA_DIR | Private directory for the separate staging configuration, encryption key and SQLite data. |
| GAD_CARDANO_PORT | Staging HTTP port, default 5180. |
| GAD_POSTGRES_URL | Used by hosted staging and supported provisioning tools. Leave unset for local staging. |

Stop the server with Ctrl+C. Restart using the same launch block. Existing accounts keep their original passwords. To start a clean SQLite rehearsal, use a new GAD_DATA_DIR, such as gad-rehearsal-sqlite-02. Preserve the original folder. Never reuse a live database, wallet seed, API key or production evidence in the demo.

## 5. Optional local PostgreSQL

Use Docker with Compose v2 and WSL integration if applicable. Stop the SQLite server first. The backend Compose file runs PostgreSQL 16 on 127.0.0.1:5543. Use the bundled development credentials only on this local machine. Use a fresh database name if gad_demo already contains another project's records.

```bash
cd "$HOME/Projects/EviTrace-gad-cardano"
docker compose -f apps/gad/backend/compose.yaml up -d --wait &&
(
  umask 077
  unset GAD_POSTGRES_URL GAD_ADMIN_PASSWORD
  export GAD_MODE=local-demo GAD_PORT=5173
  export GAD_DATA_DIR="$HOME/.local/share/evitrace/gad-rehearsal-postgres"
  export DATABASE_URL='postgresql://gad:gad_local_demo_only@127.0.0.1:5543/gad_demo'
  export GAD_DEMO_PASSWORD='DemoLocal-2026'
  export GAD_TREASURER_PASSWORD='Treasurer-Local-2026'
  node apps/gad/backend/server.mjs
)
```

Use the same login URL and check the database field in the health response. Keep the same GAD_DATA_DIR on subsequent runs with this database. After stopping Node, stop the container without deleting its data:

```bash
docker compose -f apps/gad/backend/compose.yaml stop
```

## 6. Local Cardano staging

Choose this mode to see the wallet-enabled dashboards. It does not seed the fictional transfers or copy the hosted Neon records. The local staging server uses SQLite. Do not expect the practice credentials to work.

Obtain the team-approved Preprod deployment JSON and wallet bindings from the project maintainer. The latter is a JSON array of approved userId, role, address and paymentKeyHash mappings. Use public binding information only. The registered wallet must be available in the 1AM browser extension on Preprod. Do not put recovery phrases, wallet passwords or private signing keys into these files.

For a **new, independent** local environment, place the approved JSON files at the source paths below or adjust the paths. Run the following block once. It stops if the target folder already exists. When restoring an existing environment, use the original private directory and matching confidential.key instead.

```bash
cd "$HOME/Projects/EviTrace-gad-cardano"
export GAD_CARDANO_DATA_DIR="$HOME/.local/share/evitrace/gad-team-staging"
unset GAD_POSTGRES_URL
(
  set -e
  umask 077
  mkdir -p "$(dirname "$GAD_CARDANO_DATA_DIR")"
  mkdir -m 700 "$GAD_CARDANO_DATA_DIR"
  install -m 600 "$HOME/Downloads/cardano-deployment.json" "$GAD_CARDANO_DATA_DIR/deployment.json"
  install -m 600 "$HOME/Downloads/wallet-bindings.json" "$GAD_CARDANO_DATA_DIR/wallet-bindings.json"
  node apps/gad/backend/initialize-confidential-key.mjs
)
```

For Windows Downloads in WSL, replace $HOME/Downloads with /mnt/c/Users/YOUR_WINDOWS_USER/Downloads. Keep the target directory on the Linux filesystem. Back up confidential.key securely and separately. Never replace it for an existing database.

Provision each approved account once in the same terminal. Example for an Officer whose registered ID matches the example:

```bash
bash apps/gad/backend/provision-staging-account.sh GAD-OFFICER-01
```

Enter a new application password at the hidden prompts. Repeat for the other registered IDs in wallet-bindings.json. Then start the local server:

```bash
cd "$HOME/Projects/EviTrace-gad-cardano"
unset GAD_POSTGRES_URL
export GAD_CARDANO_DATA_DIR="$HOME/.local/share/evitrace/gad-team-staging"
export GAD_CARDANO_PORT=5180
node apps/gad/backend/staging-main.mjs
```

Open [http://127.0.0.1:5180/cardano-staging](http://127.0.0.1:5180/cardano-staging). Sign in with a provisioned account and select **Connect and verify 1AM** using its registered testnet wallet. Check [staging health](http://127.0.0.1:5180/api/v1/health). Expect cardano-staging mode and operational false. An empty evidence queue is normal on a fresh installation.

For a live cross-institution test, use the separately configured hosted service. See [Cardano hosting](docs/GAD-CARDANO-ONLY-HOSTING.md) and [Police B handoff](docs/GAD-POLICE-B-HANDOFF.md). A notification alone does not transfer custody.

## 7. Verify and troubleshoot

From the repository root after building:

```bash
npm test -w @evitrace/gad-frontend &&
(
  unset GAD_TEST_DATABASE_URL GAD_LOCAL_TEST_URL GAD_POSTGRES_URL DATABASE_URL
  cd apps/gad/backend
  node --test test.mjs test-assembled-staging.mjs test-live-preprod.mjs
)
```

| Symptom | Action |
|---|---|
| Unknown node:sqlite module | Switch to Node 24 and rerun installation and builds. An experimental SQLite warning by itself is expected on some versions. |
| Missing SDK or blank page | Build the SDK first, then the frontend. Use the port and URL for the selected mode. |
| Address already in use | Stop the previous server or change the corresponding port variable. |
| Invalid login after changing passwords | Use the original credentials for that database or choose a fresh rehearsal directory. |
| Assignment or report issuance blocked | Check the approval order and Treasurer confirmation. Submission alone leaves the operation pending. |
| Staging startup blocked | Check file ownership, directory mode 700, file modes 600, approved JSON files and the original 32-byte encryption key. |
| Wallet verification fails | Check the extension, Preprod network and account binding. Reverify after switching wallets. |
