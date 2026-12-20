#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
. scripts/lib.sh
require_macos
case "${1:-}" in
 launcher)
    name='Skydive 2 Launcher'; binary=Skydive2Launcher; suffix=launcher
    purpose=''
    set -- launcher/main.swift launcher/ProfilePlan.swift ;;
 panel)
    name='Skydive Panel Mover'; binary="$name"; suffix=panels
    purpose='Move the two verified Skydive panels and focus their input fields on request.'
    set -- -parse-as-library native/Panel*.swift ;;
 pair|typing)
    variant=$1
    if [ "$variant" = typing ]; then
      name='Skydive Typing Test'; suffix=typing
      purpose='Send two displayed practice prompts to the verified Skydive input fields during the local typing test.'
      set -- -D TYPING
    else
      name='Skydive Pair Test'; suffix=pair
      purpose='Send two displayed VĀYU test prompts to the verified Skydive input fields on request.'
      set --
    fi
    binary="$name"
    set -- "$@" -parse-as-library -import-objc-header native/PairReturn.h native/PairGate.swift native/PairApp.swift ;;
 *) fail 'Usage: sh scripts/native-app.sh launcher|panel|pair|typing' ;;
esac
id="io.github.tanish2k.many-skydives.$suffix"
work=$(mktemp -d "$PWD/build/$suffix.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
out="$work/$name.app"
base="$out/Contents"
mkdir -p "$base/MacOS" "$base/Resources"
swiftc -O "$@" -o "$base/MacOS/$binary"
if [ "$suffix" = panels ]; then
  mkdir "$work/Mover.iconset"
  swift native/MoverIcon.swift "$work/Mover.iconset"
  iconutil -c icns -o "$base/Resources/AppIcon.icns" "$work/Mover.iconset"
else
  cp "build/Direct Browser.app/Contents/Resources/AppIcon.icns" "$base/Resources/AppIcon.icns"
fi
plist="$base/Info.plist"
plutil -create xml1 "$plist"
plutil -insert CFBundleExecutable -string "$binary" "$plist"
plutil -insert CFBundleIdentifier -string "$id" "$plist"
plutil -insert CFBundleDisplayName -string "$name" "$plist"
plutil -insert CFBundleName -string "$name" "$plist"
plutil -insert CFBundlePackageType -string APPL "$plist"
plutil -insert CFBundleIconFile -string AppIcon "$plist"
plutil -insert CFBundleVersion -string 1 "$plist"
plutil -insert CFBundleShortVersionString -string 1.0 "$plist"
plutil -insert NSHighResolutionCapable -bool YES "$plist"
if [ -n "$purpose" ]; then
  plutil -insert NSAccessibilityUsageDescription -string "$purpose" "$plist"
else
  plutil -insert LSUIElement -bool YES "$plist"
fi
plutil -lint "$plist"
codesign --force --options runtime --sign - --timestamp=none "$out"
publish_app "$out" "$PWD/build/$name.app" "$id"
