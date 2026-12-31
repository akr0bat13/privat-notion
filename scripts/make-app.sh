#!/bin/sh
# Собирает dist/"Second Brain.app". Код и node копируются внутрь приложения,
# поэтому после правок в коде соберите заново.
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)"
xcrun -f swiftc >/dev/null 2>&1 || { echo "Нет swiftc. Установите: xcode-select --install"; exit 1; }
app="$dir/dist/Second Brain.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

swiftc -O -target "$(uname -m)-apple-macosx13.0" "$dir/scripts/app.swift" -o "$app/Contents/MacOS/SecondBrain"

code="$app/Contents/Resources/app"
mkdir -p "$code"
cp -R "$dir/notion.js" "$dir/obsidian.js" "$dir/claude.js" "$dir/bridge.js" "$dir/public" "$code/"

# official node: it needs only system libraries, unlike the Homebrew one
node_version=v26.0.0
arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
name="node-$node_version-darwin-$arch"
cache="$HOME/Library/Caches/second-brain-build"
if [ ! -x "$cache/$name/bin/node" ]; then
  mkdir -p "$cache"
  curl -fL --retry 3 -o "$cache/$name.tar.gz" "https://nodejs.org/dist/$node_version/$name.tar.gz"
  curl -fL --retry 3 -o "$cache/SHASUMS256.txt" "https://nodejs.org/dist/$node_version/SHASUMS256.txt"
  (cd "$cache" && grep " $name.tar.gz\$" SHASUMS256.txt | shasum -a 256 -c -)
  tar -xzf "$cache/$name.tar.gz" -C "$cache" "$name/bin/node" "$name/LICENSE"
  rm "$cache/$name.tar.gz"
fi
cp "$cache/$name/bin/node" "$app/Contents/Resources/node"
cp "$cache/$name/LICENSE" "$app/Contents/Resources/node-LICENSE"

# the Notion key stays outside the app; copied once from the repository
keys="$HOME/Library/Application Support/Second Brain"
if [ ! -f "$keys/.env" ] && [ -f "$dir/.env" ]; then
  mkdir -p "$keys"
  install -m 600 "$dir/.env" "$keys/.env"
  echo "Ключ скопирован в $keys/.env"
fi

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
          CFBundlePackageType=APPL LSMinimumSystemVersion=13.0 CFBundleIconFile=icon; do
  plutil -insert "${kv%%=*}" -string "${kv#*=}" "$plist"
done
codesign --force --sign - "$app"
echo "Готово: $app"
