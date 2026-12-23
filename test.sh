#!/usr/bin/env bash
# Installs what is missing, then runs every automated test. Exits non-zero if anything fails.
# TEST_PORT (default 13570) is the port for the browser tests.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/setup.sh"
port="${TEST_PORT:-13570}"
mkdir -p .cache
export PIP_CACHE_DIR="$PWD/.cache/pip" PIP_DISABLE_PIP_VERSION_CHECK=1

if ! cmp -s e2e/requirements.txt .venv/.installed-requirements; then
  echo "Installing the test browser (Qt WebEngine)"
  [ -x .venv/bin/python ] || "${PYTHON:-python3}" -m venv .venv
  .venv/bin/python -m pip install --quiet -r e2e/requirements.txt
  cp e2e/requirements.txt .venv/.installed-requirements
fi
build_if_needed

node_modules/.bin/vite preview --host 127.0.0.1 --port "$port" --strictPort > .cache/preview.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for _ in $(seq 50); do
  kill -0 "$server" 2>/dev/null || { cat .cache/preview.log; echo "Port $port is not free. Set TEST_PORT to another one." >&2; exit 1; }
  curl -sf -o /dev/null "http://127.0.0.1:$port/" && break
  sleep 0.2
done

# The browser tests do not depend on each other, so each runs in its own process.
names=(saved live refusal); pids=()
for n in "${names[@]}"; do
  .venv/bin/python e2e/run.py "$n" "http://127.0.0.1:$port/" > ".cache/e2e-$n.log" 2>&1 & pids+=($!)
done
failed=0
node_modules/.bin/vitest run || failed=1
for i in "${!names[@]}"; do
  if wait "${pids[$i]}"; then echo "browser: ${names[$i]} passed"
  else failed=1; echo "browser: ${names[$i]} FAILED"; cat ".cache/e2e-${names[$i]}.log"; fi
done
[ "$failed" = 0 ] && echo "All tests passed" || echo "Some tests failed"
exit "$failed"
