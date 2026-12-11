# GAD pre-Midnight review and integration checklist

Scope: exported GAD source plus the verified workspace patch at `8d5bcea`. This is a targeted engineering review, not a comprehensive independent security assessment or approval for operational use. The full Git repository and local credentials were not supplied to the reviewer.

## Fixes in this batch
- Revoke the prior authenticated cookie session and wallet grant after a successful replacement login; a failed login does not invalidate the current session. Deny same-site cross-origin browser API calls (different localhost ports) and mismatched explicit origins.
- Recheck pending notification payload against the current local receipt and finalization before offering it to the future transport; hold inconsistent events. An authenticated transport must still independently recheck chain finality, acknowledge stable IDs, and deduplicate retries. A race remains possible between pull and delivery; no delivery transport is activated.
- Reject unrelated withdrawal, certificate and governance fields, unexpected mint outside Registry initialization, and mainnet network IDs in transaction review. This is partial structural protection, not a full transaction policy. No signing or submission is enabled.

## Findings that remain open before live activation
1. **Critical / integration:** the lifecycle, ingress, notification and release services are internal factories; the permanent runtime deliberately blocks funded preparation, signing, network submission and report issuance. Do not label these live-complete.
2. **High / Cardano:** agree the commitment encoding, real shared Preprod configuration, confirmation depth and rollback recovery. Wire strict exact input/output asset quantities, datum, mint, certificates, withdrawals, fee caps, total collateral, collateral return, ADA conservation and reference-input policy before publishing a signing payload or submitting. Existing review limits are partial. A policy failure after preparation may leave a reserved candidate; require pre-persistence validation and a safe recovery path. Test genuine wallet signTx and submit on Preprod. Never fund the synthetic local deployment.
3. **High / Police B:** agree the signed message and attachment manifest, authentication, replay rules, ledger verification and acknowledgements. Implement authenticated transport and delivery/retry tests. Local ingress callback fixtures are not proof of actual Police B interoperability.
4. **High / confidentiality:** agree key backup/rotation, access audit retention, PDF malware scanning, recipient authorization and release/delivery semantics. No real documents in local practice. AES-GCM at rest does not replace these policies.
5. **High / Midnight:** obtain the SDK, verify proof semantics and binding to the exact approved report and Cardano transaction; independently recheck both ledgers before final issuance. Never accept client-supplied verification flags.
6. **Medium / browser isolation:** both development servers currently use loopback ports on the same host. Cookies are scoped by host/path, not port. Use distinct trusted hostnames/origins and HTTPS for any shared deployment; do not use real evidence in practice. The practice DB is separate and reset each launch. The new origin checks reduce cross-origin API access but do not provide cookie-level isolation across ports.
7. **Medium / usability:** queue limits are 100 and pagination is not implemented. Validate nonempty staging workflows in approved disposable fixtures, and test responsive layout, wallet switching/revocation, and error handling. Browser screenshots establish authentication, not funded workflow correctness.
8. **Medium / account lifecycle:** current staging account provisioning is offline; institutional revocation, reassignment, recovery and administrator management policies require team agreement. Local password login and wallet proof are separate.

## Validation and push gate
Run the repository backend and frontend test suites, production build, and assembled staging smoke test. The latter uses disposable identities and synthetic ingress, not network transactions. Review changed Git files and new commit history for secrets; a pattern scan is not proof that no secrets exist. Confirm remote target branch with the team. Fetch remote refs and perform a non-mutating merge-tree check before creating a PR. Do not merge or push automatically. No real wallet private keys, recovery words, confidential keys, local-login.json, DBs or provider credentials should ever be committed.

## Vinusha handover
- Share the branch/commit and test results; request the canonical Preprod deployment JSON, institution identity/seed details, Treasury funding/collateral, provider configuration approach (credentials via secure channel), commitment protocol, fee/collateral limits and confirmation/rollback policy.
- Agree Police B wire schema, signed manifest and response acknowledgement rules with the Police B developer.
- Obtain Midnight SDK version, contract deployment details, proof schemas and integration examples; agree report recipient authorization.
- Keep PR as pre-Midnight foundation, not operational completion. A live activation review and end-to-end network acceptance tests remain required.
