#!/bin/sh
# Verifies `npm run dev` (Vite dev server + Electron) with an isolated profile, temp storage
# and the mocked provider. Exit 0 only if the DEV phase passed.
set -u
cd "$(dirname "$0")/../.."
if lsof -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; then echo "port 5173 busy; stop the other dev server first" >&2; exit 2; fi
W="$(mktemp -d "${TMPDIR:-/tmp}/pk-devcheck.XXXXXX")" || exit 2
mkdir -p "$W/ud" "$W/store" "$W/out"
cp tests/fixtures/legacy-prompts-v1.json "$W/store/prompts.json"

set -m   # background job gets its own process group, so Vite + Electron can be stopped together
PK_TEST_USER_DATA="$W/ud" PK_TEST_STORAGE_DIR="$W/store" PK_AI_MOCK=1 PK_AI_FAKE_KEYCHAIN=1 \
PK_SMOKE_SCRIPT=tests/smoke/electron-smoke.js PK_SMOKE_PHASE=DEV PK_SMOKE_OUT="$W/out" \
  npm run dev >"$W/dev.log" 2>&1 &
PG=$!
i=0
while [ ! -f "$W/out/results-DEV.json" ] && [ $i -lt 120 ]; do sleep 1; i=$((i+1)); done
sleep 1
kill -TERM -- "-$PG" 2>/dev/null; wait "$PG" 2>/dev/null

sed 's/^\[[01]\] //' "$W/dev.log" | grep -E '^(PASS|FAIL)|VITE v|Local:'
if [ -f "$W/out/results-DEV.json" ] && node -e "const r=require('$W/out/results-DEV.json'); process.exit(r.length && r.every(x=>x.ok)?0:1)"; then
  rm -rf "$W"; echo "DEV CHECK PASSED (temp dir removed)"; exit 0
fi
echo "DEV CHECK FAILED; workdir kept: $W"; exit 1
