#!/bin/sh
# Запускает сервер для браузера при входе в macOS. Приложению он не нужен.
# Отключить: sh scripts/autostart.sh remove
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)"
plist="$HOME/Library/LaunchAgents/local.second-brain.plist"
launchctl unload "$plist" 2>/dev/null || true
if [ "$1" = "remove" ]; then rm -f "$plist"; echo "Автозапуск отключён"; exit 0; fi
node="$(command -v node)"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>local.second-brain</string>
  <key>ProgramArguments</key><array><string>$node</string><string>--env-file-if-exists=.env</string><string>server.js</string></array>
  <key>WorkingDirectory</key><string>$dir</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/second-brain.log</string>
</dict></plist>
PLIST
launchctl load "$plist"
echo "Готово: http://localhost:$(sed -n 's/^PORT=//p' "$dir/.env" 2>/dev/null | grep . || echo 3947)"
