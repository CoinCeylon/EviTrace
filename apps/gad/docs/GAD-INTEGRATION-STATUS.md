# GAD integration checkpoint

The staging workspace authenticates an account and a registered Cardano wallet. The persistent runtime exposes a read-only list of authorized prepared operations, filtered by wallet identity and application policy. It does not use the demo operation queue. Frontend signing controls require an explicitly enabled backend capability and a reviewed, unchanged transaction.

## Do not enable live operation signing or submission yet

- `review-policy.mjs` is a partial envelope check (fee, output destinations and ADA-only change), NOT full ledger safety validation. It still needs genuine deployment address verification, NFT quantity and exact inline datum checks, collateral limits, input-value accounting, current slot and Registry, and real provider integration.
- `hybrid-release.mjs` is a fail-closed policy helper. Its verifier is not implemented until the Midnight SDK arrives; it is not wired to a report issuance endpoint. Do not infer a confidential proof from an application status or use a dummy verifier in staging.
- Existing persistent startup requires approved deployment.json and wallet-bindings.json. Provision accounts only after approval and after replacing exposed wallet recovery phrases. Use `bash apps/gad/backend/provision-staging-account.sh APPROVED-USER-ID` with Node 22.23.5. Do not copy candidate bindings directly into active configuration without approval.
- Registry create/prepare, full role workflow APIs and operational dashboards, authenticated Police B receipt and attachment integration, genuine 1AM transaction witnesses, provider submission/reconciliation and live end-to-end tests are still outstanding. The workspace descriptions are not complete role dashboards.
- Keep sensitive data encrypted off-chain; no confidential data or fabricated Midnight confirmations are sent to Cardano.
