#!/usr/bin/env bash
# Timestamped gzip pg_dump of the production database, with local retention and,
# when docker/backup.env exists, an encrypted off-site copy with restic.
# Usage:
#   docker/scripts/backup.sh                       daily: DB + files off-site, prune
#   docker/scripts/backup.sh --predeploy <label>   before a deploy (label: [A-Za-z0-9._-]+)
# Env: BACKUP_DIR (default ./backups), RETENTION_DAYS (default 14, daily dumps),
#      PREDEPLOY_KEEP (default 10, local and off-site), COMPOSE_ENV_FILE
#      (default docker/prod.env), BACKUP_ENV_FILE (default docker/backup.env),
#      BACKUP_LOCK_TIMEOUT (default 600 s), COMPOSE_OVERRIDE (tests only).
# Cron example (daily 03:15):  15 3 * * * /opt/arquita/docker/scripts/backup.sh
set -euo pipefail

usage() {
  echo "Usage: $0 [--predeploy <label>]" >&2
  exit 2
}

mode=daily
label=""
if [[ $# -gt 0 ]]; then
  [[ $# -eq 2 && "$1" == "--predeploy" && "$2" =~ ^[A-Za-z0-9._-]+$ ]] || usage
  mode=predeploy
  label="$2"
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=docker/scripts/backup-lib.sh
source docker/scripts/backup-lib.sh

RETENTION_DAYS="${RETENTION_DAYS:-14}"
PREDEPLOY_KEEP="${PREDEPLOY_KEEP:-10}"

umask 077
mkdir -p "$BACKUP_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
if [[ "$mode" == predeploy ]]; then
  out="$BACKUP_DIR/arquita-predeploy-$stamp-$label.sql.gz"
else
  out="$BACKUP_DIR/arquita-$stamp.sql.gz"
fi
tmp="$out.partial"

# Only the daily run pings; a pre-deploy failure is reported by the deploy itself.
hc_url=""
[[ "$mode" == daily ]] && hc_url="$(backup_env_value HC_BACKUP_URL)"

on_exit() {
  local rc=$?
  rm -f "$tmp"
  if [[ $rc -eq 0 ]]; then hc_ping "$hc_url"; else hc_ping "$hc_url" fail; fi
}
trap on_exit EXIT

hc_ping "$hc_url" start
take_lock

# shellcheck disable=SC2016 # vars must expand inside the container
# pg_dump runs inside the container, using its own POSTGRES_* env.
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl --clean --if-exists' \
  | gzip -9 > "$tmp"

gzip -t "$tmp"
# grep without -q: an early exit would SIGPIPE gunzip and trip pipefail.
if ! gunzip -c "$tmp" | grep -E '^COPY public\._prisma_migrations ' > /dev/null; then
  echo "Dump check failed: no _prisma_migrations data in the dump" >&2
  exit 1
fi
mv "$tmp" "$out"
echo "Backup written: $out ($(du -h "$out" | cut -f1))"

# Local retention: daily dumps by age, pre-deploy dumps by count.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'arquita-*.sql.gz' -o -name 'gestion_arca-*.sql.gz' \) \
  ! -name 'arquita-predeploy-*' -mtime +"$RETENTION_DAYS" -print -delete \
  | sed 's/^/Pruned old backup: /'
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'arquita-predeploy-*.sql.gz' | sort -r \
  | tail -n +"$((PREDEPLOY_KEEP + 1))" | while IFS= read -r old; do
    rm -f "$old"
    echo "Pruned old backup: $old"
  done

# Off-site copy. Runs under `if !`, so set -e is off: every step needs `|| return 1`.
offsite() {
  local tags=(--tag db --tag "$mode")
  [[ -n "$label" ]] && tags+=(--tag "$label")
  gunzip -c "$out" | restic_run backup --host arquita --stdin --stdin-filename arquita.sql "${tags[@]}" || return 1
  if [[ "$mode" == daily ]]; then
    restic_run backup --host arquita --tag files /data/worker_storage /data/caddy_data || return 1
    restic_run forget --host arquita --group-by host --tag db,daily \
      --keep-daily 7 --keep-weekly 4 --keep-monthly 6 || return 1
    restic_run forget --host arquita --group-by host --tag files \
      --keep-daily 7 --keep-weekly 4 --keep-monthly 6 || return 1
    restic_run forget --host arquita --group-by host --tag db,predeploy \
      --keep-last "$PREDEPLOY_KEEP" || return 1
    # Separate prune: `forget --prune` only prunes when that forget removed something.
    restic_run prune || return 1
  else
    restic_run forget --host arquita --group-by host --tag db,predeploy \
      --keep-last "$PREDEPLOY_KEEP" || return 1
  fi
}

if ! offsite_enabled; then
  echo "Off-site copy disabled: $BACKUP_ENV_FILE not found" >&2
elif ! offsite; then
  echo "Off-site copy failed; the local dump is kept: $out" >&2
  exit 1
else
  echo "Off-site copy done ($mode)"
fi

echo "Reminder: also keep CREDENTIALS_ENCRYPTION_KEY backed up apart from these dumps."
