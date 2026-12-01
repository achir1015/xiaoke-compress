#!/bin/bash
# 在 iOS 模擬器跑網頁自我測試（不用簽章、不用解鎖手機）。
# 用法：bash ios/selftest-sim.sh [模擬器名稱，預設 iPhone 17 Pro Max]
# 先在專案根目錄 npx vite build（或從 Windows 傳 dist 過來）。結果印在畫面上，完整紀錄在 /tmp/xkc-sim.log，截圖 /tmp/xkc-sim.png
cd "$(dirname "$0")"
NAME="${1:-iPhone 17 Pro Max}"
S=$(xcrun simctl list devices available | grep -F "$NAME (" | head -1 | grep -oE '[0-9A-F-]{36}')
[ -n "$S" ] || { echo "找不到模擬器 $NAME"; exit 1; }
bash sync.sh >/dev/null || exit 1
xcodebuild -project XiaokeCompress.xcodeproj -scheme XiaokeCompress -configuration Debug -sdk iphonesimulator \
  -destination "generic/platform=iOS Simulator" -derivedDataPath build/sim CODE_SIGNING_ALLOWED=NO build 2>&1 | grep -E 'error|BUILD' | tail -3
xcrun simctl boot "$S" 2>/dev/null
xcrun simctl bootstatus "$S" -b >/dev/null 2>&1
xcrun simctl install "$S" build/sim/Build/Products/Debug-iphonesimulator/XiaokeCompress.app
rm -f /tmp/xkc-sim.log
SIMCTL_CHILD_XK_SELFTEST=1 xcrun simctl launch --console-pty --terminate-running-process "$S" com.achir.xiaokecompress > /tmp/xkc-sim.log 2>&1 &
PID=$!
for i in $(seq 1 100); do grep -q 'selftest\] DONE' /tmp/xkc-sim.log 2>/dev/null && break; sleep 3; done
xcrun simctl io "$S" screenshot /tmp/xkc-sim.png >/dev/null 2>&1
kill $PID 2>/dev/null
grep -E '^\[web ' /tmp/xkc-sim.log
