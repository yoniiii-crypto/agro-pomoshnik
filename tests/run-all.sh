#!/usr/bin/env bash
# Все проверки одной командой: bash tests/run-all.sh
# Каждый тест печатает в последней строке «ALL OK» или «FAILED N». Скрипт собирает итог и выходит с ошибкой, если что-то упало.
cd "$(dirname "$0")/.." || exit 1
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
fail=0; total=0
for f in tests/sync-server.test.mjs tests/sync-merge.test.mjs tests/sync-e2e.test.js tests/sw-*.test.js tests/ui-*.test.js; do
  [ -f "$f" ] || continue
  total=$((total+1))
  out=$(timeout 600 node "$f" 2>&1); last=$(printf '%s\n' "$out" | tail -1)
  if [ "$last" = "ALL OK" ]; then echo "ok    $f"
  else fail=$((fail+1)); echo "FAIL  $f"; printf '%s\n' "$out" | grep -E '^FAIL|Error|error' | head -20 | sed 's/^/      /'; fi
done
echo "Проверок: $total, упало: $fail"
[ "$fail" -eq 0 ]
