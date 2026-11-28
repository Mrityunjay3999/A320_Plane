#!/usr/bin/env bash
# Builds nothing: serves apps/web/dist on :4173 and runs every Playwright E2E script against it.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=${E2E_OUT:-e2e-output}; mkdir -p "$OUT"
(cd apps/web && npx vite preview --port 4173 --strictPort >/dev/null 2>&1 &)
for i in $(seq 1 30); do curl -sf http://localhost:4173/ >/dev/null && break; sleep 1; done
export NODE_PATH=${NODE_PATH:-$(npm root -g)}
fail=0
for t in cold-dark-to-extpwr engine-start fire-drill mcdu training flight manual-pwa cockpit3d parity3d phase11; do
  echo "== $t"
  node tests/e2e/$t.mjs http://localhost:4173 "$OUT" || fail=1
done
pkill -f "vite preview --port 4173" || true
exit $fail
