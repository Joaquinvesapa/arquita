#!/usr/bin/env bash
# SSH forced command for the CI deploy key: runs deploy.sh and nothing else.
# authorized_keys line (one line):
#   restrict,command="/opt/arquita/docker/scripts/deploy-ssh.sh" ssh-ed25519 <key> github-actions-deploy
# Accepts SSH_ORIGINAL_COMMAND exactly `deploy vX.Y.Z` or `deploy vX.Y.Z --across-migrations`;
# anything else exits 2 with `Rejected command.` and runs nothing.
# deploy.sh runs detached from the session (a dropped connection never stops a deploy);
# this script streams the run's lines from deploy.log and exits with deploy.sh's exit code.
set -euo pipefail
# ASCII-only matching: [0-9] must not accept other scripts' digits.
export LC_ALL=C

cmd="${SSH_ORIGINAL_COMMAND:-}"
re='^deploy (v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))( --across-migrations)?$'
if [[ ! "$cmd" =~ $re ]]; then
  echo "Rejected command." >&2
  exit 2
fi

args=("${BASH_REMATCH[1]}")
[[ -n "${BASH_REMATCH[5]}" ]] && args+=(--across-migrations)
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
log="$(cd "$dir/../.." && pwd)/deploy.log"
touch "$log"
offset="$(stat -c %s "$log")"
status="$(mktemp)"
# If the session drops, nobody reads the status: remove it and let the deploy go on.
trap 'rm -f "$status"' EXIT
trap 'exit 129' HUP INT TERM PIPE

# New session, no terminal, no pipes to sshd: deploy.sh writes deploy.log itself.
setsid bash -c '"$1" "${@:3}"; rc=$?; [[ -e "$2" ]] && echo "$rc" > "$2"' \
  _ "$dir/deploy.sh" "$status" "${args[@]}" < /dev/null > /dev/null 2>&1 &
pid=$!
tail -c +"$((offset + 1))" -f --pid="$pid" "$log" || true
wait "$pid" || true
rc="$(cat "$status" 2> /dev/null || true)"
[[ "$rc" =~ ^[0-9]+$ ]] || rc=1
exit "$rc"
