#!/bin/sh
# Real Electron smoke test with an isolated profile + storage and a mocked AI provider.
# Usage: npm run build:web && tests/smoke/run-smoke.sh
#   PK_SMOKE_KEEP=1        keep the temp dir even when everything passes
#   PK_SMOKE_FORCE_FAIL=1  inject one failing check (proves the runner exits nonzero)
# Exit status: 0 only if every phase's Electron process exited 0.
set -u
cd "$(dirname "$0")/../.."

[ -f frontend/dist/index.html ] || { echo "frontend/dist missing: run npm run build:web first" >&2; exit 2; }

# The runner creates and owns its work dir; it never deletes a path it did not create.
W="$(mktemp -d "${TMPDIR:-/tmp}/pk-smoke.XXXXXX")" || exit 2
mkdir -p "$W/A/ud" "$W/A/store" "$W/A/out" "$W/C/ud" "$W/C/store" "$W/C/out"
cp tests/fixtures/legacy-prompts-v1.json "$W/A/store/prompts.json"
cp tests/fixtures/legacy-prompts-v1.json "$W/C/store/prompts.json"

run() { # $1 phase, $2 profile, $3 optional default-folder override. Returns Electron's own exit status.
  PK_TEST_USER_DATA="$W/$2/ud" PK_TEST_STORAGE_DIR="${3:-$W/$2/store}" PK_SMOKE_LIB="$W/$2/store" PK_AI_MOCK=1 PK_AI_FAKE_KEYCHAIN=1 PK_LOAD_DIST=1 \
  PK_SMOKE_SCRIPT=tests/smoke/electron-smoke.js PK_SMOKE_PHASE="$1" PK_SMOKE_OUT="$W/$2/out" \
  PK_SMOKE_BACKUP_DIR="$W/A/out" ELECTRON_DISABLE_SECURITY_WARNINGS=1 \
  ./node_modules/.bin/electron . >"$W/$1.stdout.log" 2>"$W/$1.stderr.log"
  code=$?
  grep -E '^(PASS|FAIL)' "$W/$1.stdout.log"
  if [ ! -f "$W/$2/out/results-$1.json" ]; then
    echo "FAIL  phase $1 produced no results (electron exit $code)"
    [ $code -eq 0 ] && code=1
  fi
  echo "-- phase $1 electron exit: $code"
  return $code
}

status=0
echo "== Phase A: fresh profile, legacy v1 library";                run A A || status=1
echo "== Phase B: relaunch same profile";                          run B A || status=1
mv "$W/A/store" "$W/A/store-moved"
echo "== Phase D: library folder unavailable at launch";           run D A "$W/A/default-D" || status=1
[ -d "$W/A/store-moved" ] && mv "$W/A/store-moved" "$W/A/store"
mkdir -p "$W/E/ud" "$W/E/store" "$W/E/out"
echo "== Phase E: no library connected, Auto-backup off";          run E E /dev/null/pk-no-library || status=1
echo "== Phase C: fresh profile, localStorage + backup restore";   run C C || status=1

if [ $status -eq 0 ] && [ "${PK_SMOKE_KEEP:-0}" != "1" ]; then
  rm -rf "$W"
  echo "ALL PHASES PASSED (temp dir removed)"
else
  echo "workdir kept for inspection: $W"
fi
exit $status
