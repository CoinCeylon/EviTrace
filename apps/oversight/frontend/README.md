# React + TypeScript + Vite

## Oversight dashboard

The dashboard uses `GET /api/dashboard` and requires the local Oversight backend.

Configure the API with:

```text
VITE_OVERSIGHT_API_URL=http://localhost:4004
```

## Cardano blockchain monitoring

The Blockchain Monitoring page uses `/api/blockchain/status`,
`/api/blockchain/transactions` and
`/api/blockchain/evidence/:evidenceId`.

It does not invent transaction identifiers or claim verified commitments.
The existing Cardano environment and commitment protocol remain integration
blockers until the blockchain team supplies a finalized protocol and approved
server credentials.

## Digital signature verification

The Digital Signatures page uses `/api/signatures/keys` and
`/api/signatures/evidence/:evidenceId`. Results are calculated on request.

The interface does not present a valid Ed25519 signature as complete evidence
authenticity or institutional trust. Public keys are fiction/demo records unless
a future external identity process establishes real institutional ownership.

Use `.env.example` as the safe template. Do not commit `.env` credentials or secrets.

Start the applications:

```powershell
npm run dev -w @evitrace/oversight-backend
npm run dev -w @evitrace/oversight-frontend
```

Open `http://localhost:5173/dashboard`.

The dashboard labels stored demo institutions and events. It does not present
stored institution status as live connectivity or verification records as
independently successful verification.

## Institution monitoring

The Institutions page reads `/api/institutions`. Each detail route reads
`/api/institutions/:institutionId` and paginated activity from
`/api/institutions/:institutionId/activity`.

Supported activity filters are event type and inclusive date range.
Institution status labels describe stored database values, not live health.

## Evidence tracking

The Evidence page reads `/api/evidence` and supports server-side search and
filters. Evidence detail pages read `/api/evidence/:evidenceId` and
`/api/evidence/:evidenceId/timeline`.

The timeline distinguishes source-recorded events from independent custody,
signature, hash and blockchain verification. Long event hashes and transaction
references are shown only in expandable technical details.

## Chain of custody audit

The custody audit page calls
`GET /api/custody-audit/:evidenceId`. It provides a live manual rerun control
and evidence-ID selection. Evidence IDs passed from the Evidence page are
accepted through `?evidenceId=...`.

Audit findings are database calculations. Signature and blockchain coverage
remain unavailable until later independent verification tasks.

## Transfer monitoring

The Transfers page reads `/api/transfers` and `/api/transfers/summary`.
Transfer details read `/api/transfers/:transferId`.

Overdue states are based on `TRANSFER_ACK_TIMEOUT_HOURS`, with a 24-hour
development default. Receipt, custody, signature and blockchain states remain
separate and are not represented as equivalent.

## Alerts and incident management

The Alerts page lists persisted alerts and provides a read-only anomaly
detection preview. Persistence is disabled by default and no review or
assignment controls are enabled without authentication and authorization.

## Oversight report printing

The Reports page generates transient authenticated report previews and provides
a browser-native Print / Save as PDF action. The print stylesheet uses A4
portrait layout and hides application navigation and controls.

Browser printing does not create an automated server-side PDF. The user must
select Save as PDF in the browser print dialog.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
