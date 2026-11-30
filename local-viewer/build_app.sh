#!/bin/bash
# Builds "Redstone Local.app" (a standalone Electron window) in /Applications. Drag it to your Dock.
# Clicking it: shows the Redstone sign-in in a small window; once you are signed in it fetches your data
# and swaps the same window to the viewer. No npm install: it reuses the Electron runtime
# already on this Mac (override with ELECTRON_APP=/path/to/Electron.app). macOS only.
# No Electron yet?  npm install --prefix "$HOME/.redstone-electron" electron   (then run this script again)
# Icon: local-viewer/launcher/icon.png if present, otherwise a generated placeholder (icon.svg).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="${APP_DIR:-/Applications}/Redstone Local.app"
LAUNCH="$HERE/launcher"
mkdir -p "$LAUNCH"

# --- Electron runtime to copy
if [ -z "${ELECTRON_APP:-}" ]; then
  for c in "$HOME/.redstone-electron/node_modules/electron/dist/Electron.app" \
           "$HERE/desktop/node_modules/electron/dist/Electron.app" \
           "$(ls -d "$HOME"/Documents/GitHub/*/node_modules/electron/dist/Electron.app 2>/dev/null | tail -1 || true)" \
           /Applications/Electron.app; do
    [ -d "$c" ] && { ELECTRON_APP="$c"; break; }
  done
fi
[ -d "${ELECTRON_APP:-}" ] || { cat >&2 <<'MSG'
No Electron.app found. Install one (needs Node.js and npm), then run this script again:
    npm install --prefix "$HOME/.redstone-electron" electron
or point ELECTRON_APP=/path/to/Electron.app at an existing copy.
MSG
  exit 1; }

# --- icon
if [ ! -f "$LAUNCH/icon.png" ]; then
  [ -f "$LAUNCH/icon.svg" ] || cat > "$LAUNCH/icon.svg" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect x="64" y="64" width="896" height="896" rx="200" fill="#b3122b"/>
  <text x="512" y="700" font-family="Helvetica Neue, Arial" font-size="620" font-weight="700" fill="#fff" text-anchor="middle">R</text>
</svg>
SVG
  TMP="$(mktemp -d)"; qlmanage -t -s 1024 -o "$TMP" "$LAUNCH/icon.svg" >/dev/null 2>&1
  cp "$TMP/icon.svg.png" "$LAUNCH/icon.png"; rm -rf "$TMP"
fi
WORK="$(mktemp -d)"; ICONSET="$WORK/icon.iconset"; mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$LAUNCH/icon.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$LAUNCH/icon.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$WORK/icon.icns"

# --- bundle: Electron runtime + our app code
rm -rf "$APP"
ditto "$ELECTRON_APP" "$APP"
rm -rf "$APP/Contents/Resources/app" "$APP/Contents/Resources/default_app.asar"
mkdir -p "$APP/Contents/Resources/app"
cp "$HERE/desktop/main.js" "$HERE/desktop/preload.js" "$HERE/desktop/package.json" "$APP/Contents/Resources/app/"
cp -R "$HERE/app" "$APP/Contents/Resources/app/app"
cp "$WORK/icon.icns" "$APP/Contents/Resources/electron.icns"
PB=/usr/libexec/PlistBuddy; P="$APP/Contents/Info.plist"
$PB -c "Set :CFBundleName 'Redstone Local'" "$P"
$PB -c "Set :CFBundleDisplayName 'Redstone Local'" "$P" 2>/dev/null || $PB -c "Add :CFBundleDisplayName string 'Redstone Local'" "$P"
$PB -c "Set :CFBundleIdentifier local.redstone.viewer" "$P"
$PB -c "Delete :ElectronAsarIntegrity" "$P" 2>/dev/null || true
codesign --force --deep -s - "$APP" >/dev/null 2>&1
rm -rf "$WORK"
touch "$APP"
echo "Built: $APP"
