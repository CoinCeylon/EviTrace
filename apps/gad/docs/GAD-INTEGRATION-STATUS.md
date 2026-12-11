# GAD integration checkpoint

The staging workspace authenticates an account and a registered Cardano wallet. The persistent runtime exposes a read-only list of authorized prepared operations, filtered by wallet identity and application policy. It does not use the demo operation queue. Frontend signing controls require an explicitly enabled backend capability and a reviewed, unchanged transaction.

## Do not enable live operation signing or submission yet

- `review-policy.mjs` is a partial envelope check (fee, output destinations and ADA-only change), NOT full ledger safety validation. It still needs genuine deployment address verification, NFT quantity and exact inline datum checks, collateral limits, input-value accounting, current slot and Registry, and real provider integration.
- `hybrid-release.mjs` is a fail-closed policy helper. Its verifier is not implemented until the Midnight SDK arrives; it is not wired to a report issuance endpoint. Do not infer a confidential proof from an application status or use a dummy verifier in staging.
- Existing persistent startup requires approved deployment.json and wallet-bindings.json. Provision accounts only after approval and after replacing exposed wallet recovery phrases. Use `bash apps/gad/backend/provision-staging-account.sh APPROVED-USER-ID` with Node 22.23.5. Do not copy candidate bindings directly into active configuration without approval.
- Registry create/prepare, full role workflow APIs and operational dashboards, authenticated Police B receipt and attachment integration, genuine 1AM transaction witnesses, provider submission/reconciliation and live end-to-end tests are still outstanding. The workspace descriptions are not complete role dashboards.
- Keep sensitive data encrypted off-chain; no confidential data or fabricated Midnight confirmations are sent to Cardano.


## Role workspace batch

- Staging now exposes role-specific metadata from the existing receipt, examination, account and Registry tables. No legacy demo records are read. The authenticated Examiner can start or complete an examination only when the existing workflow validates a finalized assignment. This records application activity, not a Midnight proof.
- Admin can see provisioned account metadata and Registry status, with request/prepare UI only if the real backend advertises Registry actions. The permanent launcher still does not activate that service. The Treasury uses the authorized transaction queue; no balance or submission is invented.
- Officer receipt intake and reviewed acceptance/rejection, private report authoring and supervisor review, live state/provider checks, encrypted documents, and Midnight integration remain outstanding. The report release route is NOT enabled. No actual Police B endpoint is added until sender authentication and the shared data/commitment protocol are confirmed.


## Confidential workflow batch

- Optional AES-256-GCM encrypted, versioned SQLite records use a separate 32-byte private key and authenticated transfer/type/version metadata. `node apps/gad/backend/initialize-confidential-key.mjs` is an explicit one-time setup command for an already approved private staging directory (not run by this patch). Stop the server first, back up the key securely and separately from the database, and never replace an existing key. Losing the key loses access to encrypted records. Key rotation, backup and disaster recovery procedures still need team validation.
- Officer saves private inspection records and manually rejects an awaiting receipt atomically. Rejection preserves Police B custody, does not enqueue Treasury approval, and currently does not notify Police B. No acceptance proof or live transaction is fabricated.
- Assigned Examiner can save findings while examination is active, upload a PDF after completion, and submit corrected versions after Supervisor return. Active finalized Supervisor can approve or return the exact version; an approval is local, not a Cardano signature or Midnight proof. The proposed salted report commitment format requires team agreement before use on either chain. Prior versions remain encrypted. PDFs are limited to 1 MiB and checked for encoding/envelope only, not parsed or malware-scanned. Internal review downloads are plaintext and require controlled handling. SQLite metadata, access patterns and existing non-confidential workflow tables are not encrypted by this module.
- Confidential features are unavailable when the key is absent. No live provider, account provisioning, Police B intake, Midnight SDK, final report issuance, or release verifier is activated by this script. The existing hybrid release policy must be wired to trusted fresh verification before any issue endpoint is enabled. Local approval must not be treated as proof of report issuance.
