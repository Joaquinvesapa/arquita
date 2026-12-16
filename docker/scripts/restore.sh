#!/usr/bin/env bash
# Restore a backup made by backup.sh into the production database.
# Usage: docker/scripts/restore.sh backups/arquita-YYYYmmdd-HHMMSS.sql.gz [--yes]
#
# DESTRUCTIVE: replaces current data. Steps:
#   1. restore the dump into a scratch database <db>_restore (single transaction);
#   2. only if that succeeds: stop app/worker, drop the live database and rename
#      the scratch one into place; 3. start app/worker again.
# If step 1 fails, the live database is untouched.
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: $0 <backup.sql.gz> [--yes]" >&2
  exit 2
fi
file="$1"
[[ -f "$file" ]] || { echo "File not found: $file" >&2; exit 1; }
file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
ENV_FILE="${COMPOSE_ENV_FILE:-docker/prod.env}"
COMPOSE=(docker compose -f docker/compose.prod.yml --env-file "$ENV_FILE")

gzip -t "$file"
# A dump without migrations data (e.g. a failed restic dump) would wipe the live DB.
# grep without -q: an early exit would SIGPIPE gunzip and trip pipefail.
if ! gunzip -c "$file" | grep -E '^COPY public\._prisma_migrations ' > /dev/null; then
  echo "Refusing to restore: $file has no _prisma_migrations data." >&2
  exit 1
fi

if [[ "${2:-}" != "--yes" ]]; then
  read -r -p "This REPLACES the production database with $file. Type 'restore' to continue: " answer
  [[ "$answer" == "restore" ]] || { echo "Aborted."; exit 1; }
fi

# Variables below must expand inside the postgres container.
# shellcheck disable=SC2016
in_postgres() { "${COMPOSE[@]}" exec -T postgres sh -c "$1"; }

echo "1/3 Restoring into scratch database..."
# shellcheck disable=SC2016
in_postgres 'dropdb -U "$POSTGRES_USER" --if-exists "${POSTGRES_DB}_restore" && createdb -U "$POSTGRES_USER" "${POSTGRES_DB}_restore"'
# shellcheck disable=SC2016
gunzip -c "$file" | in_postgres 'psql -q -U "$POSTGRES_USER" -d "${POSTGRES_DB}_restore" -v ON_ERROR_STOP=1 --single-transaction' >/dev/null

echo "2/3 Swapping databases..."
"${COMPOSE[@]}" stop app worker
# shellcheck disable=SC2016
in_postgres 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE \"$POSTGRES_DB\" WITH (FORCE)" -c "ALTER DATABASE \"${POSTGRES_DB}_restore\" RENAME TO \"$POSTGRES_DB\""'

echo "3/3 Starting app and worker..."
"${COMPOSE[@]}" up -d app worker
echo "Restore complete."
