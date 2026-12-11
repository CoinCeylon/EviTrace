#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $# != 1 ]]; then echo "Usage: bash provision-staging-account.sh APPROVED-USER-ID"; exit 1; fi
read -rsp "New application password (12–200 characters): " first; echo
read -rsp "Repeat password: " second; echo
if [[ "$first" != "$second" || ${#first} -lt 12 || ${#first} -gt 200 ]]; then
    echo "Passwords do not match or length is invalid"; exit 1
fi
printf '%s\n' "$first" | node provision-staging-account.mjs "$1"
unset first second
