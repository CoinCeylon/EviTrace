# GAD PostgreSQL development migration

For the Cardano staging backend at commit 870bb14. Neon project polished-glade-84540512, development branch br-sparkling-resonance-bisf1rjk, database neondb, schema gad. The ten tables already exist there. Do not run 001.sql again. The connection guard restricts the remote target to that branch. No production cutover is included.

## Import from WSL

Keep the existing SQLite installation and backups. Run these from the repository root with Node 24 and the existing dependencies. Use only authorized synthetic development records. Do not upload confidential evidence, passwords, keys or database URLs to chat or Git. Back up the database with SQLite's backup API or after clean shutdown. Keep a protected separate backup of confidential.key. Stop writers and the hosted app before copying. Keep them stopped until verifying the import.

1. Run `bash apps/gad/backend/postgres/migrate.sh check`. It reads the private local gad-preprod-live directory in a read-only SQLite transaction. It checks integrity, foreign keys, wallet role bindings, authenticated decryption and JSON, and displays row counts. Set GAD_CARDANO_DATA_DIR to override the path.
2. In Neon select gad-migration and neondb. Turn off connection pooling for the connection string. Run `bash apps/gad/backend/postgres/migrate.sh dry-run`. Paste the direct URI only at the hidden terminal prompt. This sends records to Neon inside a rolled-back transaction. Use check alone to keep all data local.
3. After approving the data and backup, run `bash apps/gad/backend/postgres/migrate.sh apply`. This locks all target tables, requires them to be empty, preserves IDs and encrypted bytes, compares row digests and restarts the identity counter before committing. A failure during commit can have an unknown outcome. Verify counts before retrying. Never truncate tables to retry. This is a one-time snapshot, not ongoing synchronization.
4. Reconcile counts with the local summary. Verify the five account logins and wallet bindings in private staging. Do not run two independent custody writers or resend outbound events. Switching back to SQLite will not copy later PostgreSQL updates.

## Runtime

The existing cardano-cloud-main.mjs entrypoint and provision-staging-account.mjs select PostgreSQL with GAD_POSTGRES_URL. Without it they retain SQLite. Never use the demo DATABASE_URL for this backend. The direct endpoint uses certificate verification and a branch ID check. The worker translates only the SQL patterns used by the existing workflows. It holds one session, serializes calls, and blocks the Node event loop while waiting for queries. Use this for small single-instance staging. Measure latency before any rollout. The HTTP app and worker need restarting after a worker timeout. Do not retry ambiguous writes without reconciliation.

All existing staging configuration and approval checks remain. Keep operational signing disabled. The database does not contain deployment.json, wallet-bindings.json or confidential.key. Provision these independently at startup into a dedicated private directory owned by the process (0700, files 0600). Preserve the exact approved deployment bytes, bindings and original raw 32-byte key. Never put those files in a public repository. A free Render service must restore these files from protected secrets on each start. A deployment and live connection test have not been performed.

## Tests

Run npm test -w @evitrace/gad-backend and build the frontend before test-assembled-staging.mjs. For separate disposable local PostgreSQL databases named gad_test on loopback, initialize each with 001.sql. Use TEST_PG for node --test postgres/test-local.mjs and NODE_ENV=test with GAD_LOCAL_TEST_URL for node --test test-assembled-staging.mjs from apps/gad/backend. Use a fresh database for each. These tests write synthetic fixtures. Never point them to Neon.
