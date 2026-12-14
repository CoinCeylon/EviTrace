# GAD pre-Midnight handover

## Two separate local environments

- `http://127.0.0.1:5180/cardano-staging`: real local account authentication, real 1AM ownership proof, persisted staging workspaces. Reuses the existing isolated pre-Midnight database and local login file. No synthetic chain confirmations or live submission.
- `http://127.0.0.1:5181/`: legacy full-workflow practice with fictional evidence, local demo keys and simulated confirmation states. New separate SQLite directory each launch. Never use real evidence or operational wallet credentials here. Demo accounts use `GadDemo-2026!`, except Treasurer uses `PracticeTreasury-2026!`. These intentionally non-secret demo credentials are not staging credentials.

Run `bash apps/gad/backend/run-local-workspaces.sh` from the repository after building. If more than one pre-Midnight session exists, pass the exact session directory as its argument. Stop old servers first. Ctrl+C stops both. Do not upload the credential file, confidential key, or local DB. No external access or automatic Git push.

## Validation

`npm test -w @evitrace/gad-backend`, `npm test -w @evitrace/gad-frontend`, `npm run build -w @evitrace/gad-frontend`, then `node --test apps/gad/backend/test-assembled-staging.mjs`. The assembled test uses disposable keys, a disposable DB and synthetic ingress; it tests five identities, workspace filtering, challenge supersession, explicit revocation, inspection/draft/rejection/outbox and disabled release/submission. Legacy demo suite checks multi-role simulated workflow. Browser verification must still be manually checked after layout changes.

## Before any live activation

1. Team-approved shared Preprod deployment (Police A/B/GAD identities, seed UTxOs, contract addresses/policies) and commitment encoding; replace synthetic local deployment, never fund it.
2. Treasury funding and collateral, trusted provider and current-slot/confirmation readers; approved fee/output/asset/datum/mint/certificate/withdrawal/collateral policy. Current review policy is partial, not a complete transaction audit. Wire complete checks before any signing/submission activation.
3. Real 1AM partial witness signing, multi-signer confirmation/reconciliation and rollback recovery; initialize Registry and verify finalized active Supervisor. No wallet seed phrases or private keys in repo.
4. Police B authentication, exact signed message/attachment schema and replay protection; bind source verification to ledger, decide protocol for acknowledgements, outbox retry and duplicate handling.
5. Midnight SDK, proof semantics and commitment binding to same approved version and Cardano transaction, independent trusted proof verification; no fabricated proof receipts.
6. Recipient authorization, final report release and delivery, PDF malware scanning and key backup/rotation, independent security review.

The local lifecycle factory, outbox and report release authorization are internal services. Live route wiring, deployment, proof verification and actual report delivery are not complete. The staging layout is a new responsive shell around the existing real panels; legacy practice design remains separate. Local tests and demo behavior do not prove on-chain correctness.
