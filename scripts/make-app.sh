#!/bin/sh
# Собирает dist/"Second Brain.app". Приложение запускает сервер из этой папки,
# поэтому после переноса репозитория или смены node соберите заново.
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)"
node="$(command -v node)" || { echo "Нет node в PATH"; exit 1; }
xcrun -f swiftc >/dev/null 2>&1 || { echo "Нет swiftc. Установите: xcode-select --install"; exit 1; }
app="$dir/dist/Second Brain.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

swiftc -O -target "$(uname -m)-apple-macosx13.0" "$dir/scripts/app.swift" -o "$app/Contents/MacOS/SecondBrain"

tmp="$(mktemp -d)"
mkdir "$tmp/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$dir/public/icon-512.png" --out "$tmp/icon.iconset/icon_${s}x${s}.png" >/dev/null
  [ $s = 512 ] || sips -z $((s*2)) $((s*2)) "$dir/public/icon-512.png" --out "$tmp/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/icon.iconset" -o "$app/Contents/Resources/icon.icns"
rm -rf "$tmp"

plist="$app/Contents/Info.plist"
plutil -create xml1 "$plist"
for kv in CFBundleName="Second Brain" CFBundleIdentifier=local.second-brain.app CFBundleExecutable=SecondBrain \
          CFBundlePackageType=APPL LSMinimumSystemVersion=13.0 CFBundleIconFile=icon RepoPath="$dir" NodePath="$node"; do
  plutil -insert "${kv%%=*}" -string "${kv#*=}" "$plist"
done
plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$plist"
codesign --force --sign - "$app"
echo "Готово: $app"
