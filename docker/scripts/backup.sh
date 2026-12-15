#!/usr/bin/env bash
# Timestamped gzip pg_dump of the production database, with retention.
# Run from anywhere:  docker/scripts/backup.sh
# Env: BACKUP_DIR (default ./backups), RETENTION_DAYS (default 14),
#      COMPOSE_ENV_FILE (default docker/prod.env).
# Cron example (daily 03:15):  15 3 * * * /opt/arquita/docker/scripts/backup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
ENV_FILE="${COMPOSE_ENV_FILE:-docker/prod.env}"
COMPOSE=(docker compose -f docker/compose.prod.yml --env-file "$ENV_FILE")

umask 077
mkdir -p "$BACKUP_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
out="$BACKUP_DIR/arquita-$stamp.sql.gz"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

# shellcheck disable=SC2016 # vars must expand inside the container
# pg_dump runs inside the container, using its own POSTGRES_* env.
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl --clean --if-exists' \
  | gzip -9 > "$tmp"

gzip -t "$tmp"
mv "$tmp" "$out"
echo "Backup written: $out ($(du -h "$out" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 \( -name 'arquita-*.sql.gz' -o -name 'gestion_arca-*.sql.gz' \) -type f -mtime +"$RETENTION_DAYS" -print -delete \
  | sed 's/^/Pruned old backup: /'

echo "Reminder: also keep CREDENTIALS_ENCRYPTION_KEY backed up apart from these dumps."
