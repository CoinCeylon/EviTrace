#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "$0")"
read -r -s -p 'Direct gad-migration Neon URL (hidden): ' GAD_POSTGRES_URL
printf '\n'
export GAD_POSTGRES_URL
exec node check.mjs
