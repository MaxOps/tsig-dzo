#!/usr/bin/env bash
# Apply the ACTib server.ts integration patch (from repo root).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [[ ! -f server.ts ]]; then
  echo "error: run from tsig-dzo repo root (server.ts missing)" >&2
  exit 1
fi
if grep -q "segmentWithActib" server.ts 2>/dev/null; then
  echo "server.ts already has ACTib integration"
  exit 0
fi
patch -p1 < patches/server.actib.patch
echo "Applied patches/server.actib.patch to server.ts"
