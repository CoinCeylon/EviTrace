#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(git rev-parse --show-toplevel)"
export NVM_DIR="$HOME/.nvm"
if [[ -s "$NVM_DIR/nvm.sh" ]]; then . "$NVM_DIR/nvm.sh"; nvm use 22.23.5; fi
if [[ -z "${GAD_CHECK_SESSION:-}" ]]; then
  shopt -s nullglob
  sessions=()
  for d in "$HOME/.local/share/evitrace/gad-pre-midnight-local"/session-*; do
    [[ -f "$d/wallet-bindings.json" && -f "$d/deployment.json" ]] && sessions+=("$d")
  done
  if [[ ${#sessions[@]} -eq 1 ]]; then export GAD_CHECK_SESSION="${sessions[0]}"
  else
    printf 'Set GAD_CHECK_SESSION to your exact existing local staging session directory (not a credential file).\n'; exit 1
  fi
fi
if [[ -z "${BLOCKFROST_PROJECT_ID:-}" ]]; then
  read -r -s -p 'Optional Blockfrost Preprod project ID (hidden; Enter to skip): ' BLOCKFROST_PROJECT_ID
  printf '\n'
  [[ -n "$BLOCKFROST_PROJECT_ID" ]] || { echo 'Read-only provider check skipped; no credentials supplied.'; exit 0; }
  export BLOCKFROST_PROJECT_ID
fi
trap 'unset BLOCKFROST_PROJECT_ID' EXIT
# Optional GAD_SHARED_DEPLOYMENT (approved JSON path) and GAD_COLLATERAL_REF (txid#index)
# are read from the environment. The local synthetic config is never used for live Registry queries.
timeout 90s node apps/gad/backend/check-preprod.mjs
