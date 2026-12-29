#!/bin/sh
# Runs every folder of the Bruno collection at the same time. Each folder starts with its own
# guest, so they don't get in each other's way.
set -eu
cd "$(dirname "$0")/collection"
results=$(mktemp -d)

for folder in [0-9]*/; do
  name=${folder%/}
  (
    ../node_modules/.bin/bru run "$name" -r --noproxy \
      --env-var backendUrl=http://backend:4000 \
      --env-var timeSkipperUrl=http://time-skipper:4010 \
      > "$results/$name" 2>&1 && touch "$results/$name.passed"
  ) &
done
wait

failed=0
for folder in [0-9]*/; do
  name=${folder%/}
  if [ -e "$results/$name.passed" ]; then
    echo "Bruno: $name passed, with $(grep -c '^   ✓' "$results/$name") tests"
  else
    cat "$results/$name"
    echo "Bruno: $name FAILED"
    failed=1
  fi
done
exit "$failed"
