#!/usr/bin/env bash
# Shared helpers for backup.sh and restore-drill.sh. Not executable on its own:
#   source docker/scripts/backup-lib.sh   (after `cd "$ROOT"`)
# Env: BACKUP_DIR, COMPOSE_ENV_FILE, BACKUP_ENV_FILE, COMPOSE_OVERRIDE,
#      BACKUP_LOCK_TIMEOUT (see backup.sh).

BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
ENV_FILE="${COMPOSE_ENV_FILE:-docker/prod.env}"
BACKUP_LOCK_TIMEOUT="${BACKUP_LOCK_TIMEOUT:-600}"
# Absolute and exported: compose resolves the restic env_file from it.
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-docker/backup.env}"
[[ "$BACKUP_ENV_FILE" == /* ]] || BACKUP_ENV_FILE="$PWD/$BACKUP_ENV_FILE"
export BACKUP_ENV_FILE

COMPOSE=(docker compose -f docker/compose.prod.yml)
[[ -n "${COMPOSE_OVERRIDE:-}" ]] && COMPOSE+=(-f "$COMPOSE_OVERRIDE")
COMPOSE+=(--env-file "$ENV_FILE")

# Runs restic in the compose `restic` service (reads the Docker volumes).
restic_run() { "${COMPOSE[@]}" run --rm -T restic "$@"; }

offsite_enabled() { [[ -f "$BACKUP_ENV_FILE" ]]; }

# Prints KEY's value from the backup env file. Never `source` the secrets file.
backup_env_value() {
  [[ -f "$BACKUP_ENV_FILE" ]] || return 0
  sed -n "s/^$1=//p" "$BACKUP_ENV_FILE" | tail -n 1
}

# hc_ping <url> [start|fail]: healthchecks.io ping. Empty url: no-op. Never fails.
hc_ping() {
  local url="$1"
  [[ -n "$url" ]] || return 0
  [[ -n "${2:-}" ]] && url="$url/$2"
  # The URL is a secret token: never print it.
  curl -sS -f -m 10 --retry 3 -o /dev/null "$url" 2> /dev/null \
    || echo "Warning: healthcheck ping failed (${2:-success})" >&2
}

# Serializes backup runs (cron vs deploy vs drill). Lock lives for the process.
take_lock() {
  mkdir -p "$BACKUP_DIR"
  exec 9> "$BACKUP_DIR/.backup.lock"
  flock -w "$BACKUP_LOCK_TIMEOUT" 9 || {
    echo "Another backup is running (lock $BACKUP_DIR/.backup.lock)" >&2
    exit 1
  }
}
