# Sourced by run.sh and test.sh. Installs and builds only what is missing, all inside this folder.
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
export npm_config_cache="$PWD/.npm-cache" npm_config_update_notifier=false

command -v node >/dev/null || { echo "Node.js 22.18 or newer is needed: https://nodejs.org" >&2; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' \
  || { echo "Node.js 22.18 or newer is needed; this is $(node --version)" >&2; exit 1; }

if ! cmp -s package-lock.json node_modules/.installed-lock; then
  echo "Installing packages, including about 400 MB of translation models. This happens once."
  npm ci --no-audit --no-fund || { echo "Install failed. The first run needs a network connection." >&2; exit 1; }
  cp package-lock.json node_modules/.installed-lock
fi

# When an ancestor cannot be listed, launch the tools by their package paths.
if ! node -e 'require("node:fs").realpathSync(process.cwd())' 2>/dev/null; then
  export NODE_OPTIONS="${NODE_OPTIONS:-} --preserve-symlinks --preserve-symlinks-main --require=./scripts/workspace-paths.cjs"
fi

build_if_needed() {
  if [ ! -f dist/.built ] || [ -n "$(find src public index.html vite.config.ts tsconfig.json package-lock.json -newer dist/.built -print | head -1)" ]; then
    echo "Building the site"
    node node_modules/typescript/bin/tsc
    node node_modules/vite/bin/vite.js build
    touch dist/.built
  fi
}
