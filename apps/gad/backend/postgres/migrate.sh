#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")"
export GAD_CARDANO_DATA_DIR="${GAD_CARDANO_DATA_DIR:-$HOME/.local/share/evitrace/gad-preprod-live}"
mode="${1:-check}"
case "$mode" in
  check) unset GAD_POSTGRES_URL ;;
  dry-run|apply)
    node import.mjs check
    if [[ "$mode" == apply ]]; then
      echo 'Stop local writers and back up SQLite and its separate key first.'
      read -r -p 'Type gad-migration to copy the records to this development branch: ' target
      [[ "$target" == gad-migration ]] || exit 1
    fi
    read -r -s -p 'Paste the direct gad-migration URL locally (hidden), then press Enter: ' GAD_POSTGRES_URL
    printf '\n'
    export GAD_POSTGRES_URL ;;
  *) echo 'Use check, dry-run or apply'; exit 1 ;;
esac
exec node import.mjs "$mode"
