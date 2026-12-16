#!/usr/bin/env bash
# Weekly restore drill: checks the off-site restic repository, restores the latest
# daily DB dump into a scratch database <db>_drill, asserts applied migrations and
# drops it. The live database is never written.
# Usage: docker/scripts/restore-drill.sh
# Env: COMPOSE_ENV_FILE (default docker/prod.env), BACKUP_ENV_FILE (default
#      docker/backup.env), BACKUP_DIR (lock location), BACKUP_LOCK_TIMEOUT (600 s).
# Cron example (Sundays 04:30):  30 4 * * 0 /opt/arquita/docker/scripts/restore-drill.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=docker/scripts/backup-lib.sh
source docker/scripts/backup-lib.sh

if ! offsite_enabled; then
  echo "Restore drill needs the off-site repository: $BACKUP_ENV_FILE not found" >&2
  exit 1
fi

hc_url="$(backup_env_value HC_DRILL_URL)"

# Variables below must expand inside the postgres container.
# shellcheck disable=SC2016
in_postgres() { "${COMPOSE[@]}" exec -T postgres sh -c "$1"; }
# shellcheck disable=SC2016
drop_drill_db() { in_postgres 'dropdb -U "$POSTGRES_USER" --if-exists "${POSTGRES_DB}_drill"'; }

locked=0
on_exit() {
  local rc=$?
  # Without the lock, the drill DB may belong to another run: leave it alone.
  if [[ "$locked" == 1 ]]; then
    drop_drill_db > /dev/null 2>&1 || { echo "Warning: could not drop the drill database" >&2; rc=1; }
  fi
  if [[ $rc -eq 0 ]]; then hc_ping "$hc_url"; else hc_ping "$hc_url" fail; fi
  exit "$rc"
}
trap on_exit EXIT

hc_ping "$hc_url" start
take_lock
locked=1

echo "1/3 Checking the repository..."
restic_run check --read-data-subset=5%

snapshot="$(restic_run snapshots --host arquita --tag db,daily --latest 1 --json \
  | { grep -o '"short_id":"[^"]*"' || true; } | tail -n 1 | cut -d'"' -f4)"
if [[ -z "$snapshot" ]]; then
  echo "No off-site daily DB snapshot found" >&2
  exit 1
fi

echo "2/3 Restoring snapshot $snapshot into the drill database..."
drop_drill_db
# shellcheck disable=SC2016
in_postgres 'createdb -U "$POSTGRES_USER" "${POSTGRES_DB}_drill"'
# shellcheck disable=SC2016
restic_run dump --host arquita "$snapshot" /arquita.sql \
  | in_postgres 'psql -q -U "$POSTGRES_USER" -d "${POSTGRES_DB}_drill" -v ON_ERROR_STOP=1 --single-transaction' > /dev/null

echo "3/3 Checking migrations..."
# shellcheck disable=SC2016
count="$(in_postgres 'psql -U "$POSTGRES_USER" -d "${POSTGRES_DB}_drill" -v ON_ERROR_STOP=1 -tAc "SELECT count(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL"')"
if ! [[ "$count" =~ ^[0-9]+$ ]] || [[ "$count" -eq 0 ]]; then
  echo "Restore drill failed: no applied migrations in the restored dump" >&2
  exit 1
fi
# shellcheck disable=SC2016
latest="$(in_postgres 'psql -U "$POSTGRES_USER" -d "${POSTGRES_DB}_drill" -v ON_ERROR_STOP=1 -tAc "SELECT migration_name FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY finished_at DESC LIMIT 1"')"
echo "Restore drill passed: $count migrations, latest $latest (snapshot $snapshot)"
