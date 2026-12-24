#!/usr/bin/env bash
# Installs what is missing, then runs every automated test. Exits non-zero if anything fails.
# TEST_PORT (default 13570) and the port after it are used for the browser tests.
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
browser_python=.venv/bin/python
# A sandbox may block macOS from canonicalising the venv launcher path.
if ! "$browser_python" -V >/dev/null 2>&1; then
  browser_python=$(sed -n 's/^executable = //p' .venv/pyvenv.cfg)
  export PYTHONPATH="$PWD/.venv/lib/$("$browser_python" -c 'import sys;print("python%d.%d"%sys.version_info[:2])')/site-packages"
fi
build_if_needed

node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$port" --strictPort > .cache/preview.log 2>&1 &
server=$!
# The same files from a plain file server in a sub-folder, as on GitHub Pages.
mkdir -p .cache/host && ln -sfn ../../dist .cache/host/lost-dose
"$browser_python" -m http.server "$((port + 1))" --bind 127.0.0.1 --directory .cache/host > .cache/host.log 2>&1 &
host=$!
trap 'kill "$server" "$host" 2>/dev/null || true' EXIT
wait_for() { # process, port, path, log
  for _ in $(seq 75); do
    kill -0 "$1" 2>/dev/null || { cat "$4"; echo "Port $2 is not free. Set TEST_PORT to another one." >&2; exit 1; }
    curl -sf -o /dev/null "http://127.0.0.1:$2$3" && return
    sleep 0.2
  done
  echo "The test server on port $2 did not start" >&2; exit 1
}
wait_for "$server" "$port" / .cache/preview.log
wait_for "$host" "$((port + 1))" /lost-dose/ .cache/host.log

# The browser tests do not depend on each other, so each runs in its own process.
names=(saved live refusal); pids=()
sites=("http://127.0.0.1:$port/" "http://127.0.0.1:$port/" "http://127.0.0.1:$((port + 1))/lost-dose/")
for i in "${!names[@]}"; do
  n="${names[$i]}"
  "$browser_python" e2e/run.py "$n" "${sites[$i]}" > ".cache/e2e-$n.log" 2>&1 & pids+=($!)
done
failed=0
node node_modules/vitest/vitest.mjs run || failed=1
for i in "${!names[@]}"; do
  if wait "${pids[$i]}"; then echo "browser: ${names[$i]} passed"
  else failed=1; echo "browser: ${names[$i]} FAILED"; cat ".cache/e2e-${names[$i]}.log"; fi
done
[ "$failed" = 0 ] && echo "All tests passed" || echo "Some tests failed"
exit "$failed"
