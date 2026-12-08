#!/bin/zsh
# shot.sh <html> <png> <width> <height>
CH=~/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell
"$CH" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --virtual-time-budget=6000 --window-size=$3,$4 --screenshot="$2" "file://$1" 2>/dev/null
