#!/usr/bin/env bash
# End-to-end test of backup.sh, restore-drill.sh and the off-site runbook commands.
# Usage: pnpm test:backups   (or: bash docker/scripts/test-backups.sh)
# Needs Docker with compose, flock, curl and node. Runs its own compose project
# (postgres + restic with a local repository volume) and removes it at the end.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

TMP="$(mktemp -d)"
export COMPOSE_PROJECT_NAME="arquita-backuptest-$$"
export COMPOSE_ENV_FILE="$TMP/prod.env"
export COMPOSE_OVERRIDE="$TMP/override.yml"
export BACKUP_DIR="$TMP/backups"
GOOD_ENV="$TMP/backup.env"
BAD_ENV="$TMP/backup-bad.env"
HC_LOG="$TMP/hc.log"
SCRATCH_VOLUME="${COMPOSE_PROJECT_NAME}_restore_scratch"
COMPOSE=(docker compose -f docker/compose.prod.yml -f "$COMPOSE_OVERRIDE" --env-file "$COMPOSE_ENV_FILE")
HC_PID=""
FAILURES=0

cleanup() {
  [[ -n "$HC_PID" ]] && kill "$HC_PID" 2>/dev/null || true
  "${COMPOSE[@]}" --profile backup down -v --remove-orphans >/dev/null 2>&1 || true
  docker volume rm -f "$SCRATCH_VOLUME" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

# --- helpers -----------------------------------------------------------------
fail() {
  echo "    FAIL: $*" >&2
  CASE_OK=0
}
start_case() {
  CASE_NAME="$1"
  CASE_OK=1
  : > "$HC_LOG"
}
end_case() {
  if [[ "$CASE_OK" == 1 ]]; then
    echo "ok   - $CASE_NAME"
  else
    echo "FAIL - $CASE_NAME"
    FAILURES=$((FAILURES + 1))
  fi
}
# run <cmd...>: captures RC, OUT, ERR without aborting on failure.
run() {
  set +e
  "$@" > "$TMP/out" 2> "$TMP/err"
  RC=$?
  set -e
  OUT="$(cat "$TMP/out")"
  ERR="$(cat "$TMP/err")"
}
expect_rc() { [[ "$RC" == "$1" ]] || fail "exit code $RC, expected $1 (stderr: $ERR)"; }
expect_rc_nonzero() { [[ "$RC" != 0 ]] || fail "exit code 0, expected a failure"; }
expect_err() { grep -qF -- "$1" <<< "$ERR" || fail "stderr lacks '$1' (stderr: $ERR)"; }
expect_out() { grep -qF -- "$1" <<< "$OUT" || fail "stdout lacks '$1' (stdout: $OUT)"; }
count_files() { find "$BACKUP_DIR" -maxdepth 1 -type f -name "$1" 2>/dev/null | wc -l | tr -d ' '; }
expect_files() {
  local n
  n="$(count_files "$1")"
  [[ "$n" == "$2" ]] || fail "$n files matching $1, expected $2"
}
expect_no_partial() { [[ "$(count_files '*.partial')" == 0 ]] || fail "a .partial file was left"; }
hc_paths() { tr '\n' ' ' < "$HC_LOG" | sed 's/ $//'; }
expect_pings() { [[ "$(hc_paths)" == "$1" ]] || fail "pings '$(hc_paths)', expected '$1'"; }
restic_cmd() { BACKUP_ENV_FILE="$GOOD_ENV" "${COMPOSE[@]}" run --rm -T restic "$@"; }
# snapshot_count <tags>: number of snapshots carrying all the tags.
snapshot_count() {
  restic_cmd snapshots --host arquita --tag "$1" --json 2>/dev/null | { grep -o '"short_id"' || true; } | wc -l | tr -d ' '
}
expect_snapshots() {
  local n
  n="$(snapshot_count "$1")"
  [[ "$n" == "$2" ]] || fail "$n snapshots tagged $1, expected $2"
}
# shellcheck disable=SC2016 # expands inside the container
psql_live() { "${COMPOSE[@]}" exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tAq' ; }
# shellcheck disable=SC2016
db_exists() { "${COMPOSE[@]}" exec -T postgres sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname = '$1'\""; }
reset_backups() {
  rm -rf "$BACKUP_DIR"
  mkdir -p "$BACKUP_DIR"
}

# --- setup -------------------------------------------------------------------
sed 's/CHANGE_ME/testsecret/' docker/prod.env.example > "$COMPOSE_ENV_FILE"
cat > "$COMPOSE_OVERRIDE" <<'YAML'
services:
  restic:
    volumes:
      - restic_repo:/repo
      - restic_repo_empty:/repo-empty
  # Test-only writer for the worker_storage volume (restic mounts it read-only).
  seed:
    profiles: [backup]
    image: alpine:3
    volumes:
      - worker_storage:/w
volumes:
  restic_repo:
  restic_repo_empty:
YAML

HC_PORT="$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')"
node -e '
const fs = require("fs");
require("http").createServer((req, res) => {
  // Only healthcheck paths: ignore unrelated local probes of the port.
  if (/^\/(backup|drill)/.test(req.url)) fs.appendFileSync(process.argv[2], req.url + "\n");
  res.end("OK");
}).listen(Number(process.argv[1]), "127.0.0.1");
' "$HC_PORT" "$HC_LOG" &
HC_PID=$!

cat > "$GOOD_ENV" <<EOF
RESTIC_REPOSITORY=/repo
RESTIC_PASSWORD=test-password
HC_BACKUP_URL=http://127.0.0.1:$HC_PORT/backup
HC_DRILL_URL=http://127.0.0.1:$HC_PORT/drill
EOF
sed 's/^RESTIC_PASSWORD=.*/RESTIC_PASSWORD=wrong-password/' "$GOOD_ENV" > "$BAD_ENV"
EMPTY_ENV="$TMP/backup-empty.env"
sed 's#^RESTIC_REPOSITORY=.*#RESTIC_REPOSITORY=/repo-empty#' "$GOOD_ENV" > "$EMPTY_ENV"
# gzip shim: `gzip -t` fails, everything else goes to the real gzip.
SHIM_DIR="$TMP/shim"
mkdir -p "$SHIM_DIR"
cat > "$SHIM_DIR/gzip" <<EOF
#!/usr/bin/env bash
for a in "\$@"; do [[ "\$a" == -t ]] && { echo "shim: corrupt" >&2; exit 1; }; done
exec $(command -v gzip) "\$@"
EOF
chmod +x "$SHIM_DIR/gzip"

echo "Setting up postgres and the restic repository..."
"${COMPOSE[@]}" up -d --wait postgres >/dev/null 2>&1
psql_live <<'SQL'
CREATE TABLE "_prisma_migrations" (
  id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz,
  migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz,
  started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0);
INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name)
  VALUES ('m1', 'c1', now() - interval '1 day', '20260101000000_init'), ('m2', 'c2', now(), '20260201000000_more');
CREATE TABLE clients (id int PRIMARY KEY, name text);
INSERT INTO clients VALUES (1, 'marker-client');
SQL
"${COMPOSE[@]}" run --rm -T seed sh -c 'echo worker-file-content > /w/marker.txt' >/dev/null 2>&1
restic_cmd init >/dev/null 2>&1
BACKUP_ENV_FILE="$EMPTY_ENV" "${COMPOSE[@]}" run --rm -T restic init >/dev/null 2>&1
reset_backups

# --- cases -------------------------------------------------------------------
start_case "local only: no backup env file"
run env BACKUP_ENV_FILE="$TMP/missing.env" docker/scripts/backup.sh
expect_rc 0
expect_err "Off-site copy disabled: $TMP/missing.env not found"
expect_out "Backup written: $BACKUP_DIR/arquita-"
expect_files 'arquita-2*.sql.gz' 1
expect_no_partial
expect_snapshots db 0
expect_pings ""
end_case

start_case "daily off-site: dump and files uploaded, pings start and success"
reset_backups
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh
expect_rc 0
expect_files 'arquita-2*.sql.gz' 1
expect_snapshots db,daily 1
expect_snapshots files 1
restic_cmd dump --host arquita --tag db,daily latest /arquita.sql > "$TMP/dump.sql" 2>/dev/null || fail "restic dump failed"
grep -q 'marker-client' "$TMP/dump.sql" || fail "off-site dump lacks the seeded row"
grep -qE '^COPY public\._prisma_migrations ' "$TMP/dump.sql" || fail "off-site dump lacks _prisma_migrations"
expect_pings "/backup/start /backup"
end_case

start_case "pre-deploy: named file, tags, no pings"
reset_backups
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh --predeploy v1.2.3
expect_rc 0
expect_files 'arquita-predeploy-2*-v1.2.3.sql.gz' 1
expect_files 'arquita-2*.sql.gz' 0
expect_snapshots db,predeploy,v1.2.3 1
expect_snapshots db,daily 1
expect_pings ""
end_case

start_case "bad arguments: exit 2 with usage, no files"
reset_backups
for args in "--predeploy" "--predeploy bad/label" "--predeploy a b" "--nope"; do
  # shellcheck disable=SC2086 # split on purpose
  run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh $args
  expect_rc 2
  expect_err "Usage:"
done
expect_files '*' 0
expect_pings ""
end_case

start_case "pre-deploy retention: keep last PREDEPLOY_KEEP=3 local and off-site"
reset_backups
for v in r1 r2 r3 r4 r5; do
  run env BACKUP_ENV_FILE="$GOOD_ENV" PREDEPLOY_KEEP=3 docker/scripts/backup.sh --predeploy "$v"
  expect_rc 0
  sleep 1
done
expect_files 'arquita-predeploy-*.sql.gz' 3
expect_files 'arquita-predeploy-*-r1.sql.gz' 0
expect_files 'arquita-predeploy-*-r2.sql.gz' 0
expect_files 'arquita-predeploy-*-r5.sql.gz' 1
expect_snapshots db,predeploy 3
expect_snapshots db,predeploy,r1 0
expect_snapshots db,predeploy,r5 1
end_case

start_case "age prune: old daily removed, old pre-deploy kept"
reset_backups
touch -d '30 days ago' "$BACKUP_DIR/arquita-20200101-000000.sql.gz" \
  "$BACKUP_DIR/gestion_arca-20200101-000000.sql.gz" \
  "$BACKUP_DIR/arquita-predeploy-20200101-000000-old.sql.gz"
run env BACKUP_ENV_FILE="$TMP/missing.env" docker/scripts/backup.sh
expect_rc 0
expect_out "Pruned old backup: $BACKUP_DIR/arquita-20200101-000000.sql.gz"
expect_files 'arquita-20200101-000000.sql.gz' 0
expect_files 'gestion_arca-*.sql.gz' 0
expect_files 'arquita-predeploy-20200101-000000-old.sql.gz' 1
expect_files 'arquita-2*.sql.gz' 1
end_case

start_case "dump check: missing _prisma_migrations fails with no file and no snapshot"
reset_backups
before="$(snapshot_count db,daily)"
psql_live <<< 'ALTER TABLE "_prisma_migrations" RENAME TO "_prisma_migrations_hidden";'
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh
psql_live <<< 'ALTER TABLE "_prisma_migrations_hidden" RENAME TO "_prisma_migrations";'
expect_rc 1
expect_err "Dump check failed"
expect_files '*.sql.gz' 0
expect_no_partial
expect_snapshots db,daily "$before"
expect_pings "/backup/start /backup/fail"
end_case

start_case "dump check: invalid gzip fails with no file and no snapshot"
reset_backups
before="$(snapshot_count db,daily)"
run env BACKUP_ENV_FILE="$GOOD_ENV" PATH="$SHIM_DIR:$PATH" docker/scripts/backup.sh
expect_rc 1
expect_files '*.sql.gz' 0
expect_no_partial
expect_snapshots db,daily "$before"
expect_pings "/backup/start /backup/fail"
end_case

start_case "off-site failure: wrong password exits 1, local dump kept"
reset_backups
run env BACKUP_ENV_FILE="$BAD_ENV" docker/scripts/backup.sh
expect_rc 1
expect_err "Off-site copy failed; the local dump is kept: $BACKUP_DIR/arquita-"
expect_files 'arquita-2*.sql.gz' 1
expect_no_partial
expect_pings "/backup/start /backup/fail"
end_case

start_case "lock held: exit 1"
reset_backups
exec 8> "$BACKUP_DIR/.backup.lock"
flock 8
run env BACKUP_ENV_FILE="$GOOD_ENV" BACKUP_LOCK_TIMEOUT=1 docker/scripts/backup.sh
expect_rc 1
expect_err "Another backup is running"
expect_files '*.sql.gz' 0
expect_pings "/backup/start /backup/fail"
# A drill that did not get the lock must not drop the drill DB of the run holding it.
# shellcheck disable=SC2016
"${COMPOSE[@]}" exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" "${POSTGRES_DB}_drill"'
run env BACKUP_ENV_FILE="$GOOD_ENV" BACKUP_LOCK_TIMEOUT=1 docker/scripts/restore-drill.sh
expect_rc 1
expect_err "Another backup is running"
[[ -n "$(db_exists arquita_drill)" ]] || fail "drill without the lock dropped the drill database"
# shellcheck disable=SC2016
"${COMPOSE[@]}" exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" --if-exists "${POSTGRES_DB}_drill"'
exec 8>&-
end_case

start_case "restore drill: passes, drill DB dropped, live DB unchanged"
reset_backups
psql_live <<< "INSERT INTO clients VALUES (2, 'after-backup');"
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/restore-drill.sh
expect_rc 0
expect_out "Restore drill passed: 2 migrations, latest 20260201000000_more"
[[ -z "$(db_exists arquita_drill)" ]] || fail "drill database still exists"
[[ "$(psql_live <<< 'SELECT count(*) FROM clients;')" == 2 ]] || fail "live database changed"
expect_pings "/drill/start /drill"
end_case

start_case "restore drill failure: wrong password pings /fail, no drill DB"
run env BACKUP_ENV_FILE="$BAD_ENV" docker/scripts/restore-drill.sh
expect_rc_nonzero
expect_err "wrong password"
[[ -z "$(db_exists arquita_drill)" ]] || fail "drill database still exists"
expect_pings "/drill/start /drill/fail"
run env BACKUP_ENV_FILE="$TMP/missing.env" docker/scripts/restore-drill.sh
expect_rc 1
expect_err "not found"
end_case

start_case "restore drill: empty repository fails with a clear message"
run env BACKUP_ENV_FILE="$EMPTY_ENV" docker/scripts/restore-drill.sh
expect_rc 1
expect_err "No off-site daily DB snapshot found"
[[ -z "$(db_exists arquita_drill)" ]] || fail "drill database still exists"
expect_pings "/drill/start /drill/fail"
end_case

start_case "off-site prune: forgotten daily data is pruned"
for d in 01 02 03 04 05 06 07 08 09 10 11 12; do
  head -c 524288 /dev/urandom | restic_cmd backup --host arquita --stdin --stdin-filename arquita.sql \
    --tag db --tag daily --time "2019-01-$d 00:00:00" >/dev/null 2>&1 || fail "seeding snapshot $d"
done
packs_before="$(restic_cmd list packs 2>/dev/null | wc -l | tr -d ' ')"
reset_backups
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh
expect_rc 0
packs_after="$(restic_cmd list packs 2>/dev/null | wc -l | tr -d ' ')"
[[ "$packs_after" -lt "$packs_before" ]] || fail "packs $packs_before -> $packs_after, expected fewer"
run restic_cmd check
expect_rc 0
end_case

start_case "restore.sh: refuses a dump without _prisma_migrations"
gzip < /dev/null > "$TMP/empty.sql.gz"
run docker/scripts/restore.sh "$TMP/empty.sql.gz" --yes
expect_rc 1
expect_err "Refusing to restore: $TMP/empty.sql.gz has no _prisma_migrations data."
[[ "$(psql_live <<< 'SELECT count(*) FROM clients;')" == 2 ]] || fail "live database changed"
# A valid dump passes the check and reaches the confirmation prompt.
run_valid="$(find "$BACKUP_DIR" -maxdepth 1 -name 'arquita-2*.sql.gz' | head -n 1)"
set +e
echo no | docker/scripts/restore.sh "$run_valid" > "$TMP/out" 2> "$TMP/err"
RC=$?
set -e
OUT="$(cat "$TMP/out")"
ERR="$(cat "$TMP/err")"
expect_rc 1
expect_out "Aborted."
grep -qF "Refusing" <<< "$ERR" && fail "valid dump refused"
end_case

start_case "runbook: restore files and DB dump from off-site"
docker volume create "$SCRATCH_VOLUME" >/dev/null
run env BACKUP_ENV_FILE="$GOOD_ENV" "${COMPOSE[@]}" run --rm -T -v "$SCRATCH_VOLUME:/restore" restic \
  restore latest:/data/worker_storage --host arquita --tag files --target /restore
expect_rc 0
got="$(docker run --rm -v "$SCRATCH_VOLUME:/r:ro" alpine:3 cat /r/marker.txt 2>/dev/null || true)"
[[ "$got" == "worker-file-content" ]] || fail "restored file content '$got'"
run env BACKUP_ENV_FILE="$GOOD_ENV" docker/scripts/backup.sh
expect_rc 0
restic_cmd dump --host arquita --tag db latest /arquita.sql 2>/dev/null | gzip > "$TMP/runbook.sql.gz"
grep -qE '^COPY public\._prisma_migrations ' < <(gunzip -c "$TMP/runbook.sql.gz") || fail "runbook dump lacks _prisma_migrations"
run restic_cmd snapshots
expect_rc 0
end_case

if [[ "$FAILURES" -gt 0 ]]; then
  echo "$FAILURES case(s) failed"
  exit 1
fi
echo "All backup cases passed"
