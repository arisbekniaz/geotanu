#!/bin/bash
# Аккаунттарды Firebase эмуляторында тексеру (нағыз Firebase-ке тимейді). Репо түбірінен:
#   bash tools/test_cloud.sh [скриншот-папкасы]
# Қажет: firebase-tools, Java (brew install openjdk@21), Playwright.
set -e
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH"
node tools/build_public.js >/dev/null
[ -d functions/node_modules ] || (cd functions && npm install --silent)
python3 -m http.server 8766 >/dev/null 2>&1 & SP=$!
trap "kill $SP 2>/dev/null" EXIT
firebase emulators:exec --only auth,firestore,functions --project demo-geotanu "node tools/e2e_cloud.js $1" 2>&1 \
  | grep -vE "^i  |emulators: |Running script|Shutting down|Stopping|^\s*$|Script exited successfully"
