#!/bin/sh
# No builds, installation, launches, control actions, or permission prompts.
cd "$(dirname "$0")/.." || exit 1
. scripts/lib.sh
[ "$(uname -s)" = Darwin ] || fail "The native prototype needs macOS. The research/ control works separately."
echo "macOS $(sw_vers -productVersion), $(uname -m)"
[ "$(id -u)" != 0 ] || fail "Use your normal user account."
xcode-select -p >/dev/null 2>&1 || fail "Install Xcode Command Line Tools first."
for t in node npm make clang++ swiftc codesign iconutil plutil; do
  command -v "$t" >/dev/null || fail "Missing $t. See README.md."
done
node -e 'const [m,n]=process.versions.node.split(".").map(Number);if(m<22||(m===22&&n<12))process.exit(1)' || fail "Need Node.js 22.12 or newer."
node_includes >/dev/null
echo "Node $(node -v), npm $(npm -v), Node headers present"
echo "Native build prerequisites found."
app="$HOME/.codex/skydive/Skydive.app"
if [ -e "$app" ]; then
  expected='=anchor apple generic and identifier "com.openai.sky.dive" and certificate leaf[subject.OU] = "2DC432GLL2"'
  codesign --verify --deep --strict --test-requirement="$expected" "$app" || fail "Skydive does not match the tested signing identity. Do not start it through this launcher."
  echo "Managed Skydive $(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist") found."
  node test/preflight.cjs
else
  echo "No managed Skydive. Offline tests still work. Set up Skydive in ChatGPT before a live run."
fi
if [ -e 'build/Direct Browser.app' ] && [ -e 'build/Skydive 2 Launcher.app' ]; then
  codesign --verify --strict --deep 'build/Direct Browser.app'
  codesign --verify --strict --deep 'build/Skydive 2 Launcher.app'
  echo 'Core app signatures verified.'
else
  echo 'Run make build to create both local apps.'
fi
