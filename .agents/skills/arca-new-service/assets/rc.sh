#!/usr/bin/env bash
# Sends one command to the running arca-recon driver and prints its answer.
#   rc.sh <dir> '<json command>'
# Example: rc.sh /tmp/arca-recon '{"cmd":"screenshot"}'
set -euo pipefail
dir=$1
command=$2
done_count=$(find "$dir" -maxdepth 1 -name 'out-*.json' | wc -l)
next=$((done_count + 1))
printf '%s' "$command" >"$dir/.cmd.tmp"
mv "$dir/.cmd.tmp" "$dir/cmd.json"
for _ in $(seq 1 300); do # 300 x 0.3 s = 90 s
  if [ -f "$dir/out-$next.json" ]; then
    cat "$dir/out-$next.json"
    echo
    exit 0
  fi
  sleep 0.3
done
echo "timeout: no out-$next.json after 90 s" >&2
exit 1
