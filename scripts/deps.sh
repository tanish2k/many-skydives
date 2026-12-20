#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
. scripts/lib.sh
require_macos
command -v node >/dev/null && command -v npm >/dev/null || fail "Install Node.js 22.12 or newer, including npm."
node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<22||(major===22&&minor<12))process.exit(1)' || fail "Node.js 22.12 or newer required."
node_includes >/dev/null
[ ! -L node_modules ] || fail "Refusing to overwrite linked dependencies."
if [ -x "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ] &&
   cmp -s package-lock.json build/.deps-lock && cmp -s package.json build/.deps-package; then
  exit 0
fi
npm ci --ignore-scripts --no-fund --no-audit
node node_modules/electron/install.js
[ -x "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ] || fail "Electron download is missing. Check the proxy and Electron install settings."
cp package-lock.json build/.deps-lock
cp package.json build/.deps-package
