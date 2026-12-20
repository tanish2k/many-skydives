# Shell routines shared by local builds. Run scripts from the checkout root.
set -eu
umask 077

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

require_macos() {
  [ "$(uname -s)" = Darwin ] || fail "Native builds need macOS. See research/ for the portable experiment."
  [ "$(id -u)" != 0 ] || fail "Build and run as your normal macOS user."
  [ ! -L build ] || fail "Refusing to write through a build directory symlink."
  mkdir -p build
}

node_includes() {
  inc=$(node -p "require('path').resolve(require('fs').realpathSync(process.execPath),'../../include/node')")
  inc=${NODE_INCLUDE_DIR:-$inc}
  [ -f "$inc/node_api.h" ] || fail "Missing Node headers. Set NODE_INCLUDE_DIR to the directory containing node_api.h."
  printf '%s\n' "$inc"
}

# Never replace a running, foreign or linked application. Staging and the
# destination live on the same volume. Only discard our previous build.
publish_app() {
  src=$1
  dst=$2
  id=$3
  /usr/bin/codesign --verify --deep --strict "$src"
  [ ! -L "$dst" ] || fail "Refusing to replace an application symlink."
  if [ -e "$dst" ]; then
    ident=$(/usr/bin/plutil -extract CFBundleIdentifier raw "$dst/Contents/Info.plist")
    [ "$ident" = "$id" ] || fail "Unexpected app at $dst. Move it aside first."
    if /bin/ps -xww -o comm= | /usr/bin/grep -Fq "$dst/Contents/"; then
      fail "Quit $(basename "$dst") before rebuilding. No running bundle was replaced."
    fi
    mv "$dst" "$work/previous.app"
    if ! mv "$src" "$dst"; then
      mv "$work/previous.app" "$dst"
      fail "Could not publish $(basename "$dst"). Restored the previous build."
    fi
  else
    mv "$src" "$dst"
  fi
  printf 'Verified %s\n' "$dst"
}
