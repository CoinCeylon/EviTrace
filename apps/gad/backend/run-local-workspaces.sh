#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 22.23.5
unset GAD_MODE GAD_TEST_DATABASE_URL DATABASE_URL GAD_DATA_DIR GAD_CARDANO_DATA_DIR GAD_CARDANO_PORT GAD_DEMO_PASSWORD GAD_ADMIN_PASSWORD GAD_TREASURER_PASSWORD BLOCKFROST_PROJECT_ID
BASE="$HOME/.local/share/evitrace/gad-pre-midnight-local"
DATA=$(python3 - "$BASE" "${1:-}" <<'PYDATA'
import os,sys,stat
from pathlib import Path
root=Path(sys.argv[1]); choices=[]
def private(p, directory):
 s=p.lstat(); return s.st_uid==os.getuid() and not s.st_mode&0o077 and (stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode))
assert private(root,True), 'Local root is not private'
for d in root.glob('session-*'):
 try:
  if private(d,True) and all(private(d/n,False) for n in ('deployment.json','wallet-bindings.json','confidential.key','local-login.json','cardano-staging.sqlite')): choices.append(d)
 except FileNotFoundError: pass
if sys.argv[2]:
 d=Path(sys.argv[2]); assert d in choices, 'Only an existing private pre-Midnight session is allowed'; print(d)
else:
 assert len(choices)==1, 'Pass the exact existing session directory as argument; found '+str(len(choices))+' valid local sessions: '+', '.join(map(str,choices))
 print(choices[0])
PYDATA
)
# Practice database is always separate and newly created, never an institutional database.
PRACTICE=$(mktemp -d "$BASE/practice-XXXXXXXX")
export GAD_CARDANO_DATA_DIR="$DATA" GAD_CARDANO_PORT=5180
export GAD_PORT=5181 GAD_DATA_DIR="$PRACTICE" GAD_MODE=local-demo GAD_TREASURER_PASSWORD='PracticeTreasury-2026!'
python3 - <<'PYPORT'
import socket
for port in (5180,5181):
 s=socket.socket()
 try:s.bind(('127.0.0.1',port))
 except OSError:raise SystemExit(f'Port {port} busy: stop the old local server first (Ctrl+C).')
 finally:s.close()
PYPORT
GAD_MODE=cardano-staging node apps/gad/backend/staging-main.mjs &
STAGING=$!
node apps/gad/backend/server.mjs &
PRACTICE_PID=$!
cleanup(){ kill "$STAGING" "$PRACTICE_PID" 2>/dev/null || true; wait "$STAGING" "$PRACTICE_PID" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for i in {1..60}; do
 if curl -fsS http://127.0.0.1:5180/api/v1/health >/dev/null 2>&1 && curl -fsS http://127.0.0.1:5181/api/v1/health >/dev/null 2>&1; then break; fi
 kill -0 "$STAGING" "$PRACTICE_PID" 2>/dev/null || { echo 'Server startup failed'; exit 1; }
 sleep 0.5
done
node --input-type=module <<'NODEHEALTH'
import assert from 'node:assert/strict';
const get=async p=>{const r=await fetch('http://127.0.0.1:'+p+'/api/v1/health');assert.equal(r.status,200);return r.json();};
const s=await get(5180),p=await get(5181);assert.equal(s.mode,'cardano-staging');assert.equal(s.operational,false);assert.equal(s.simulation,false);assert.equal(p.mode,'local-demo');assert.equal(p.cardano,'simulated');
NODEHEALTH
printf '\n=== BOTH LOCAL WORKSPACES READY ===\nReal wallet staging: http://127.0.0.1:5180/cardano-staging\nFictional practice: http://127.0.0.1:5181/\nExisting staging credentials: %s/local-login.json\nPractice credentials: GadDemo-2026! (except Treasurer: PracticeTreasury-2026!)\nPractice data: %s\nNo live funds, transactions or external transfers. Ctrl+C stops both servers.\n' "$DATA" "$PRACTICE"
wait -n "$STAGING" "$PRACTICE_PID"
