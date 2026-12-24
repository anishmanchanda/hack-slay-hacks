#!/usr/bin/env bash
# Serves the demo on http://localhost:$PORT (default 8000).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/setup.sh"
build_if_needed
echo "Lost Dose: http://localhost:${PORT:-8000}"
exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "${PORT:-8000}" --strictPort
