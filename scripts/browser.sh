#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
. scripts/lib.sh
require_macos
sh scripts/deps.sh
inc=$(node_includes)
for file in app/*.cjs app/*.js; do node --check "$file"; done
work=$(mktemp -d "$PWD/build/browser.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
clang++ -std=c++17 -O2 -fobjc-arc -mmacosx-version-min=14.0 -DNAPI_VERSION=8 \
  -DNODE_GYP_MODULE_NAME=Input -I"$inc" -bundle -undefined dynamic_lookup \
  -framework AppKit -framework QuartzCore -framework CoreGraphics native/Input.mm -o "$work/Input.node"
codesign --force --sign - "$work/Input.node"
mv "$work/Input.node" build/Input.node
out="$work/Direct Browser.app"
src="$PWD/node_modules/electron/dist"
ditto "$src/Electron.app" "$out"
base="$out/Contents"
res="$base/Resources"
mv "$base/MacOS/Electron" "$base/MacOS/DirectBrowser"
plist="$base/Info.plist"
id=io.github.tanish2k.many-skydives.browser
plutil -replace CFBundleDisplayName -string 'Direct Browser' "$plist"
plutil -replace CFBundleName -string 'Direct Browser' "$plist"
plutil -replace CFBundleExecutable -string DirectBrowser "$plist"
plutil -replace CFBundleIdentifier -string "$id" "$plist"
version=$(node -p "require('./app/package.json').version")
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$version" "$plist"
plutil -remove ElectronAsarIntegrity "$plist"
plutil -remove NSAppTransportSecurity "$plist"
rm -f "$res/default_app.asar"
mkdir -p "$res/app"
cp app/*.js app/*.cjs app/*.css app/*.html app/package.json build/Input.node "$res/app/"
cp "$src/LICENSE" "$src/LICENSES.chromium.html" "$res/"
mkdir -p build/AppIcon.iconset
swift native/Icon.swift
iconutil -c icns -o "$res/AppIcon.icns" build/AppIcon.iconset
plutil -replace CFBundleIconFile -string AppIcon.icns "$plist"
codesign --force --deep --sign - "$out"
publish_app "$out" "$PWD/build/Direct Browser.app" "$id"
