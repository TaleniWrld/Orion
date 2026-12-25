#!/bin/bash
# Run after npm run build. No Xcode project or developer account required.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f dist/index.html ]; then
  echo 'Build the web assets with npm run build first.' >&2
  exit 1
fi
work="$(mktemp -d "${TMPDIR:-/tmp}/orion-mac.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
bundle="$work/Orion.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources" "$work/Orion.iconset" output
cp macos/Info.plist "$bundle/Contents/"
cp -R dist "$bundle/Contents/Resources/site"
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    points=$((size * scale))
    suffix=""
    if [ "$scale" -eq 2 ]; then suffix="@2x"; fi
    sips -z "$points" "$points" public/icon-512.png --out "$work/Orion.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$work/Orion.iconset" -o "$bundle/Contents/Resources/Orion.icns"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macosx15.0" \
  -module-cache-path "${TMPDIR:-/tmp}/studyhall-swift-cache" macos/*.swift \
  -o "$bundle/Contents/MacOS/Orion"
codesign --force --sign - --timestamp=none "$bundle"
codesign --verify --strict "$bundle"
if [ -e output/Orion.app ]; then
  if [ ! -f output/Orion.app/Contents/Info.plist ] || [ "$(plutil -extract CFBundleIdentifier raw output/Orion.app/Contents/Info.plist)" != app.studyhall.desktop ]; then
    echo 'Another app already exists at output/Orion.app.' >&2
    exit 1
  fi
  mv output/Orion.app "$work/previous.app"
fi
mv "$bundle" output/Orion.app
echo 'Built output/Orion.app'
