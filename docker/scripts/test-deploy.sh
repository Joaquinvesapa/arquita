#!/usr/bin/env bash
# End-to-end test of deploy.sh and deploy-ssh.sh.
# Usage: pnpm test:deploy   (or: bash docker/scripts/test-deploy.sh)
# Needs Docker with compose, git, flock, curl and node. Builds tiny fake images
# (docker/scripts/test-deploy/*.Dockerfile), pushes them per version to a throwaway
# local registry, deploys them in its own compose project from a clone of a temp git
# origin whose tags carry this checkout's docker/ files, and removes it all at the end.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

FIXTURES="$ROOT/docker/scripts/test-deploy"
TMP="$(mktemp -d)"
ID="arquita-deploytest-$$"
ORIGIN="$TMP/origin.git"
SRC="$TMP/src"
DROOT="$TMP/deploy"
DEPLOY="$DROOT/docker/scripts/deploy.sh"
REGISTRY="$ID-registry"
LOCAL_IMG="$ID-img"
PREFIX=""
BG_PID=""
DANGLING_ID=""
FAILURES=0

unset ARQUITA_VERSION COMPOSE_ENV_FILE DEPLOY_REMOTE DEPLOY_JOB_WAIT DEPLOY_SMOKE_URLS
export COMPOSE_PROJECT_NAME="$ID"
export COMPOSE_OVERRIDE="$TMP/override.yml"
export BACKUP_ENV_FILE="$TMP/missing-backup.env"
export DEPLOY_HEALTH_TIMEOUT=20 DEPLOY_WORKER_WINDOW=3 DEPLOY_KEEP_VERSIONS=2
export DEPLOY_LOCK_TIMEOUT=1 DEPLOY_MIN_FREE_MB=1
TC=(docker compose -f "$DROOT/docker/compose.prod.yml" -f "$COMPOSE_OVERRIDE" --env-file "$DROOT/docker/prod.env")
G=(git -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false -c tag.gpgsign=false)

cleanup() {
  [[ -n "$BG_PID" ]] && kill "$BG_PID" 2>/dev/null || true
  if [[ -f "$DROOT/docker/prod.env" ]]; then
    "${TC[@]}" --profile backup down -v --remove-orphans >/dev/null 2>&1 || true
  fi
  docker rm -f -v "$REGISTRY" >/dev/null 2>&1 || true
  local pattern="^$LOCAL_IMG-"
  [[ -n "$PREFIX" ]] && pattern="^($LOCAL_IMG-|$PREFIX/)"
  docker image ls --format '{{.Repository}}:{{.Tag}}' | { grep -E "$pattern" || true; } \
    | xargs -r docker image rm -f >/dev/null 2>&1 || true
  [[ -n "$DANGLING_ID" ]] && docker image rm -f "$DANGLING_ID" >/dev/null 2>&1 || true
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
  CASE_START=$SECONDS
}
end_case() {
  if [[ "$CASE_OK" == 1 ]]; then
    echo "ok   - $CASE_NAME ($((SECONDS - CASE_START)) s)"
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
expect_rc() { [[ "$RC" == "$1" ]] || fail "exit code $RC, expected $1 (stdout: $OUT) (stderr: $ERR)"; }
expect_err() { grep -qF -- "$1" <<< "$ERR" || fail "stderr lacks '$1' (stderr: $ERR)"; }
expect_out() { grep -qF -- "$1" <<< "$OUT" || fail "stdout lacks '$1' (stdout: $OUT)"; }
free_port() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
env_version() { sed -n 's/^ARQUITA_VERSION=//p' "$DROOT/docker/prod.env" | tail -n 1; }
head_tag() { git -C "$DROOT" describe --tags --exact-match HEAD 2>/dev/null || echo none; }
container() { "${TC[@]}" ps -a -q "$1" 2>/dev/null | head -n 1; }
image_of() {
  local c
  c="$(container "$1")"
  [[ -n "$c" ]] && docker inspect -f '{{.Config.Image}}' "$c"
}
started_at() { docker inspect -f '{{.State.StartedAt}}' "$(container "$1")"; }
count_backups() { { find "$DROOT/backups" -maxdepth 1 -name "arquita-predeploy-*$1.sql.gz" 2>/dev/null || true; } | wc -l | tr -d ' '; }
predeploy_count() { count_backups ''; }
history_lines() { [[ -f "$DROOT/.deploy-history" ]] && wc -l < "$DROOT/.deploy-history" | tr -d ' ' || echo 0; }
# shellcheck disable=SC2016 # expands inside the container
psql_live() { "${TC[@]}" exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tAq'; }
deploy() { run "$DEPLOY" "$@"; }
ssh_deploy() { run env SSH_ORIGINAL_COMMAND="$1" "$DROOT/docker/scripts/deploy-ssh.sh"; }
# Image name of a service in a version (v1.7.0's compose renames the worker image).
img_name() { if [[ "$1" == worker && "$2" == v1.7.0 ]]; then echo arquita-worker-next; else echo "arquita-$1"; fi; }
# has_images <v>: the four deployed images of <v> are present locally.
has_images() {
  local n
  n="$(docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | awk -v p="$PREFIX/arquita-" -v t=":$1" 'index($0, p) == 1 && substr($0, length($0) - length(t) + 1) == t' | wc -l | tr -d ' ')"
  [[ "$n" -ge 4 ]] || fail "$n local images of $1, expected 4"
}
# log_mark / log_since: the part of deploy.log written after the mark.
log_mark() { LOG_OFF="$(stat -c %s "$DROOT/deploy.log" 2>/dev/null || echo 0)"; }
log_since() { tail -c +"$((LOG_OFF + 1))" "$DROOT/deploy.log" 2>/dev/null || true; }
# wait_log <text> <seconds>
wait_log() {
  local _
  for _ in $(seq "$2"); do
    grep -qF -- "$1" <<< "$(log_since)" && return 0
    sleep 1
  done
  return 1
}
lock_free() { flock -w "${1:-1}" "$DROOT/.deploy.lock" true; }

# expect_on <v>: prod.env, checkout and the four deployed services all on <v>.
expect_on() {
  local v="$1" s img
  [[ "$(env_version)" == "$v" ]] || fail "ARQUITA_VERSION=$(env_version), expected $v"
  [[ "$(head_tag)" == "$v" ]] || fail "checkout at $(head_tag), expected $v"
  for s in app landing worker migrate; do
    img="$(image_of "$s" || true)"
    [[ "$img" == "$PREFIX/$(img_name "$s" "$v"):$v" ]] || fail "$s runs '$img', expected $PREFIX/$(img_name "$s" "$v"):$v"
  done
}
# snapshot / expect_unchanged: nothing changed (version, checkout, containers, backups, history).
snapshot() {
  SNAP_BACKUPS="$(predeploy_count)"
  SNAP_HISTORY="$(history_lines)"
  SNAP_APP="$(container app)"
}
expect_unchanged() {
  expect_on "$1"
  [[ "$(predeploy_count)" == "$SNAP_BACKUPS" ]] || fail "a pre-deploy backup was written"
  [[ "$(history_lines)" == "$SNAP_HISTORY" ]] || fail ".deploy-history changed"
  [[ "$(container app)" == "$SNAP_APP" ]] || fail "the app container was replaced"
}
expect_backup() {
  local n
  n="$(count_backups "-$1")"
  [[ "$n" == 1 ]] || fail "$n pre-deploy backups named $1, expected 1"
}
expect_history_last() {
  local last
  last="$(tail -n 1 "$DROOT/.deploy-history" 2>/dev/null || true)"
  [[ "$last" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\ $1$ ]] \
    || fail ".deploy-history last line '$last', expected '<UTC timestamp> $1'"
}
wait_healthy() {
  local _
  for _ in $(seq 60); do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$(container "$1")" 2>/dev/null)" == healthy ]] && return 0
    sleep 1
  done
  echo "setup: $1 never became healthy" >&2
  return 1
}

# publish <version> <good|broken|nosmoke>: push the four images of a version, drop the local tags.
publish() {
  local v="$1" s src ref
  for s in app landing worker migrate; do
    src="$LOCAL_IMG-$s"
    [[ "$s" == app ]] && src="$LOCAL_IMG-app-$2"
    ref="$PREFIX/$(img_name "$s" "$v"):$v"
    docker tag "$src" "$ref"
    docker push -q "$ref" >/dev/null
    docker image rm "$ref" >/dev/null
  done
}
# version <tag> <migration>...: commit the fake migrations and tag the commit.
version() {
  local v="$1" m dir="$SRC/packages/db/prisma/migrations"
  shift
  rm -rf "$dir"
  mkdir -p "$dir"
  echo 'provider = "postgresql"' > "$dir/migration_lock.toml"
  for m in "$@"; do
    mkdir -p "$dir/$m"
    echo "-- $m" > "$dir/$m/migration.sql"
  done
  "${G[@]}" -C "$SRC" add -A
  "${G[@]}" -C "$SRC" commit -q --allow-empty -m "release $v"
  "${G[@]}" -C "$SRC" tag -a "$v" -m "$v"
}

# --- setup -------------------------------------------------------------------
echo "Setting up registry, images, git origin and the v1.0.0 stack..."
# Host network: the daemon reaches 127.0.0.1 (an insecure registry by default) even when
# Docker runs rootless with its own network namespace.
REGISTRY_PORT="$(free_port)"
docker run -d --name "$REGISTRY" --network host -e REGISTRY_HTTP_ADDR="127.0.0.1:$REGISTRY_PORT" registry:2 >/dev/null
PREFIX="127.0.0.1:$REGISTRY_PORT/arquita"
export ARQUITA_IMAGE_PREFIX="$PREFIX"
for _ in $(seq 30); do
  docker exec "$REGISTRY" wget -q -O /dev/null "http://127.0.0.1:$REGISTRY_PORT/v2/" 2>/dev/null && break
  sleep 1
done

docker build -q -t "$LOCAL_IMG-app-good" --build-arg PORT=3001 -f "$FIXTURES/web.Dockerfile" "$FIXTURES" >/dev/null
docker build -q -t "$LOCAL_IMG-app-broken" --build-arg PORT=3001 --build-arg HEALTH=broken \
  -f "$FIXTURES/web.Dockerfile" "$FIXTURES" >/dev/null
docker build -q -t "$LOCAL_IMG-app-nosmoke" --build-arg PORT=3001 --build-arg SMOKE=broken \
  -f "$FIXTURES/web.Dockerfile" "$FIXTURES" >/dev/null
docker build -q -t "$LOCAL_IMG-landing" --build-arg PORT=3000 -f "$FIXTURES/web.Dockerfile" "$FIXTURES" >/dev/null
docker build -q -t "$LOCAL_IMG-worker" -f "$FIXTURES/proc.Dockerfile" "$FIXTURES" >/dev/null
docker build -q -t "$LOCAL_IMG-migrate" --build-arg MODE=once -f "$FIXTURES/proc.Dockerfile" "$FIXTURES" >/dev/null

# Origin: tags whose trees hold this checkout's docker/ files (no ignored secrets) + fake migrations.
git init -q --bare -b main "$ORIGIN"
"${G[@]}" init -q -b main "$SRC"
git ls-files -co --exclude-standard -z -- docker .gitignore | tar --null -T - -cf - | tar -C "$SRC" -xf -
M1=20260101000000_init
M2=20260201000000_second
# v0.9.0 predates automatic deploy: no deploy scripts in its tree.
rm -f "$SRC/docker/scripts/deploy.sh" "$SRC/docker/scripts/deploy-ssh.sh"
version v0.9.0 "$M1"
cp "$ROOT/docker/scripts/deploy.sh" "$ROOT/docker/scripts/deploy-ssh.sh" "$SRC/docker/scripts/"
version v1.0.0 "$M1"
version v1.1.0 "$M1"
version v1.2.0 "$M1"
echo "# changed in v1.3.0" >> "$SRC/docker/Caddyfile"
version v1.3.0 "$M1"
version v1.4.0 "$M1" "$M2"
version v1.5.0 "$M1" "$M2"
version v1.6.0 "$M1" "$M2"
# v1.7.0's compose points the worker at a new image name.
sed -i 's#/arquita-worker:#/arquita-worker-next:#' "$SRC/docker/compose.prod.yml"
version v1.7.0 "$M1" "$M2"
cp "$ROOT/docker/compose.prod.yml" "$ROOT/docker/Caddyfile" "$SRC/docker/"
version v1.8.0 "$M1" "$M2"
version v1.8.1 "$M1" "$M2" 20260301000000_third
version v2.0.0 "$M1" "$M2"
version v2.1.0 "$M1" "$M2"
"${G[@]}" -C "$SRC" checkout -q -b side v1.0.0
"${G[@]}" -C "$SRC" commit -q --allow-empty -m "side work"
"${G[@]}" -C "$SRC" tag -a v1.9.9 -m v1.9.9
git -C "$SRC" push -q "$ORIGIN" main --tags
publish v0.9.0 good
publish v1.0.0 good
publish v1.1.0 good
publish v1.2.0 broken
publish v1.3.0 good
publish v1.4.0 broken
publish v1.5.0 good
publish v1.6.0 good
publish v1.7.0 good
publish v1.8.0 good
publish v1.8.1 good
publish v2.1.0 nosmoke
publish v1.9.9 good

git clone -q "$ORIGIN" "$DROOT"
git -C "$DROOT" checkout -q --detach v1.0.0
sed -e 's/CHANGE_ME/testsecret/' -e 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=v1.0.0/' \
  "$DROOT/docker/prod.env.example" > "$DROOT/docker/prod.env"
APP_PORT="$(free_port)"
LANDING_PORT="$(free_port)"
export DEPLOY_SMOKE_URLS="http://127.0.0.1:$APP_PORT/ http://127.0.0.1:$LANDING_PORT/"
cat > "$COMPOSE_OVERRIDE" <<YAML
services:
  app:
    init: true
    stop_grace_period: 2s
    ports: ["127.0.0.1:$APP_PORT:3001"]
  landing:
    init: true
    stop_grace_period: 2s
    ports: ["127.0.0.1:$LANDING_PORT:3000"]
  worker:
    stop_grace_period: 2s
  # Stand-in for Caddy: no ports, no TLS; only its StartedAt matters.
  caddy:
    image: busybox:1.37
    init: true
    command: ["sh", "-c", "trap 'exit 0' TERM; while :; do sleep 1; done"]
    ports: !reset []
YAML

"${TC[@]}" up -d --wait postgres >/dev/null 2>&1
# The healthcheck can pass on initdb's socket-only server; TCP means the real one is up.
for _ in $(seq 60); do
  # shellcheck disable=SC2016 # expands inside the container
  "${TC[@]}" exec -T postgres sh -c 'pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER"' 2>/dev/null && break
  sleep 1
done
psql_live <<'SQL'
CREATE TABLE "_prisma_migrations" (
  id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz,
  migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz,
  started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0);
INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name)
  VALUES ('m1', 'c1', now(), '20260101000000_init');
CREATE TABLE operation_job (id text PRIMARY KEY, status text NOT NULL);
INSERT INTO operation_job VALUES ('done', 'SUCCEEDED');
SQL
"${TC[@]}" up -d >"$TMP/setup-up.log" 2>&1 || { cat "$TMP/setup-up.log" >&2; exit 1; }
wait_healthy app
wait_healthy landing
# Some hosts (e.g. rootless Docker without a port driver) cannot reach published ports.
# There, a curl shim answers the smoke URLs from inside the live containers instead.
if ! curl -s -m 3 -o /dev/null "http://127.0.0.1:$APP_PORT/"; then
  if [[ "${CI:-}" == true ]]; then
    echo "Published ports are unreachable; the curl fallback is not allowed in CI" >&2
    exit 1
  fi
  echo "Published ports unreachable here: smoke URLs go through a curl shim"
  mkdir -p "$TMP/shim"
  cat > "$TMP/shim/curl" <<EOF
#!/usr/bin/env bash
case "\${*: -1}" in
  http://127.0.0.1:$APP_PORT/*) svc=app port=3001 ;;
  http://127.0.0.1:$LANDING_PORT/*) svc=landing port=3000 ;;
  *) exec $(command -v curl) "\$@" ;;
esac
id="\$(docker ps -q --filter label=com.docker.compose.project=$ID --filter label=com.docker.compose.service=\$svc | head -n 1)"
if [[ -n "\$id" ]] && docker exec "\$id" wget -q -O /dev/null "http://127.0.0.1:\$port/"; then echo 200; else echo 000; fi
EOF
  chmod +x "$TMP/shim/curl"
  export PATH="$TMP/shim:$PATH"
fi
SUITE_START=$SECONDS

# --- cases -------------------------------------------------------------------
start_case "usage errors: exit 2, nothing changed"
snapshot
for args in "" "1.0.0" "v1.0" "v01.0.0" "v1.1.0 --force" "v1.1.0 --across-migrations extra" "--across-migrations v1.1.0"; do
  # shellcheck disable=SC2086 # split on purpose
  deploy $args
  expect_rc 2
  expect_err "Usage: deploy.sh vX.Y.Z [--across-migrations]"
done
expect_unchanged v1.0.0
end_case

start_case "deploy-ssh.sh: rejects anything but 'deploy vX.Y.Z [--across-migrations]', passes the exit code"
SSH_DIR="$TMP/ssh"
mkdir -p "$SSH_DIR/docker/scripts"
cp "$DROOT/docker/scripts/deploy-ssh.sh" "$SSH_DIR/docker/scripts/" 2>/dev/null || fail "deploy-ssh.sh missing in the release tree"
# shellcheck disable=SC2016 # the stub expands its own args
printf '%s\n' '#!/usr/bin/env bash' 'd="$(cd "$(dirname "$0")" && pwd)"' 'printf "%s\n" "$@" > "$d/called"' \
  'echo "stub ran $*" >> "$d/../../deploy.log"' 'exit "${STUB_RC:-0}"' > "$SSH_DIR/docker/scripts/deploy.sh"
chmod +x "$SSH_DIR/docker/scripts/deploy.sh"
CALLED="$SSH_DIR/docker/scripts/called"
for cmd in "" "ls" "deploy" "deploy v1.0" "deploy v1.0.0; rm -rf /" "deploy v1.0.0 --across-migrations extra" \
  "deploy v1.0.0 extra" "deploy  v1.0.0" "deploy v1.0.0 " "deploy v01.0.0" $'deploy v1.0.0\nls' \
  "deploy v1.0.0 --force" "deploy \$(id)" $'deploy v1.0.0\n' $'deploy v1.0.0\r' $'deploy\tv1.0.0' \
  "deploy v1.0.0 --across-migrations --across-migrations" "deploy v1.0.٣" "deploy v１.0.0" \
  "deploy v1.0.0|id" "deploy v1.0.0 |id"; do
  rm -f "$CALLED"
  run env SSH_ORIGINAL_COMMAND="$cmd" "$SSH_DIR/docker/scripts/deploy-ssh.sh"
  expect_rc 2
  [[ "$ERR" == "Rejected command." ]] || fail "stderr '$ERR' for '$cmd', expected 'Rejected command.'"
  [[ ! -e "$CALLED" ]] || fail "deploy.sh ran for '$cmd'"
done
run env -u SSH_ORIGINAL_COMMAND "$SSH_DIR/docker/scripts/deploy-ssh.sh"
expect_rc 2
[[ ! -e "$CALLED" ]] || fail "deploy.sh ran without SSH_ORIGINAL_COMMAND"
run env SSH_ORIGINAL_COMMAND="deploy v1.2.3" "$SSH_DIR/docker/scripts/deploy-ssh.sh"
expect_rc 0
[[ "$(cat "$CALLED" 2>/dev/null)" == "v1.2.3" ]] || fail "deploy.sh not run with 'v1.2.3'"
expect_out "stub ran v1.2.3"
for rc in 1 3; do
  run env STUB_RC="$rc" SSH_ORIGINAL_COMMAND="deploy v10.0.20 --across-migrations" "$SSH_DIR/docker/scripts/deploy-ssh.sh"
  expect_rc "$rc"
  [[ "$(cat "$CALLED" 2>/dev/null)" == $'v10.0.20\n--across-migrations' ]] || fail "deploy.sh not run with the flag"
  expect_out "stub ran v10.0.20 --across-migrations"
done
expect_unchanged v1.0.0
end_case

start_case "preflight: tag missing, not on main, images not published, missing key, disk -> exit 1, nothing changed"
snapshot
deploy v9.9.9
expect_rc 1
expect_err "Tag v9.9.9 not found on origin"
deploy v1.9.9
expect_rc 1
expect_err "Tag v1.9.9 is not on origin/main"
deploy v2.0.0
expect_rc 1
expect_err "Images for v2.0.0 are not published"
deploy v0.9.0
expect_rc 1
expect_err "v0.9.0 predates automatic deploy: deploy it by hand (docs/deploy.md#rollback)"
cp "$DROOT/docker/prod.env" "$TMP/prod.env.bak"
sed -i '/^BETTER_AUTH_SECRET=/d; /^HEADLESS=/d' "$DROOT/docker/prod.env"
deploy v1.1.0
cp "$TMP/prod.env.bak" "$DROOT/docker/prod.env"
expect_rc 1
expect_err "Missing keys in docker/prod.env (from v1.1.0 docker/prod.env.example): BETTER_AUTH_SECRET HEADLESS"
grep -q testsecret <<< "$OUT$ERR" && fail "a prod.env value was printed"
run env DEPLOY_MIN_FREE_MB=999999999 "$DEPLOY" v1.1.0
expect_rc 1
expect_err "Not enough disk space:"
expect_unchanged v1.0.0
end_case

start_case "lock held: exit 1, nothing changed"
snapshot
exec 8> "$DROOT/.deploy.lock"
flock 8
deploy v1.1.0
exec 8>&-
expect_rc 1
expect_err "Another deploy is running"
expect_unchanged v1.0.0
end_case

start_case "pre-deploy backup fails: exit 1, nothing changed"
snapshot
psql_live <<< 'ALTER TABLE "_prisma_migrations" RENAME TO "_prisma_migrations_hidden";'
deploy v1.1.0
psql_live <<< 'ALTER TABLE "_prisma_migrations_hidden" RENAME TO "_prisma_migrations";'
expect_rc 1
expect_err "Pre-deploy backup failed: nothing was changed"
expect_unchanged v1.0.0
end_case

start_case "happy path v1.0.0 -> v1.1.0: backup, history, caddy not restarted, other images untouched"
# A dangling image that is not ours must survive the deploy.
dangling_ctr="$(docker create --label "$ID=1" busybox:1.37 true)"
DANGLING_ID="$(docker commit -m "$ID" "$dangling_ctr")"
docker rm "$dangling_ctr" >/dev/null
[[ "$(docker image inspect -f '{{len .RepoTags}}' "$DANGLING_ID" 2>/dev/null)" == 0 ]] || fail "setup: no dangling image"
caddy_before="$(started_at caddy)"
deploy v1.1.0
expect_rc 0
expect_out "Deployed v1.1.0 (previous v1.0.0)"
expect_on v1.1.0
expect_backup v1.0.0-to-v1.1.0
expect_history_last v1.1.0
[[ "$(started_at caddy)" == "$caddy_before" ]] || fail "caddy was restarted"
grep -qF "Deployed v1.1.0 (previous v1.0.0)" "$DROOT/deploy.log" || fail "deploy.log lacks the result"
docker image inspect "$DANGLING_ID" >/dev/null 2>&1 || fail "a dangling image that is not ours was removed"
end_case

start_case "broken app, no new migrations: exit 3, rolled back to v1.1.0"
snapshot
deploy v1.2.0
expect_rc 3
expect_err "Rolled back to v1.1.0"
expect_on v1.1.0
expect_backup v1.1.0-to-v1.2.0
expect_history_last v1.1.0
[[ "$(history_lines)" == "$SNAP_HISTORY" ]] || fail ".deploy-history changed"
has_images v1.1.0
end_case

start_case "Caddyfile changed v1.1.0 -> v1.3.0: caddy restarted"
caddy_before="$(started_at caddy)"
deploy v1.3.0
expect_rc 0
expect_out "Deployed v1.3.0 (previous v1.1.0)"
expect_on v1.3.0
[[ "$(started_at caddy)" != "$caddy_before" ]] || fail "caddy was not restarted"
end_case

start_case "broken app with a new migration: exit 1, not rolled back"
deploy v1.4.0
expect_rc 1
expect_err "Checks failed and v1.4.0 applied new migrations: not rolling back automatically (docs/deploy.md#rollback)"
expect_on v1.4.0
expect_history_last v1.3.0
end_case

start_case "recovery forward v1.4.0 -> v1.5.0"
deploy v1.5.0
expect_rc 0
expect_out "Deployed v1.5.0 (previous v1.4.0)"
expect_on v1.5.0
has_images v1.4.0
end_case

start_case "downgrade across migrations: refused, then allowed with --across-migrations"
snapshot
deploy v1.3.0
expect_rc 1
expect_err "v1.3.0 lacks migrations that v1.5.0 has: $M2"
expect_unchanged v1.5.0
deploy v1.3.0 --across-migrations
expect_rc 0
expect_out "Deployed v1.3.0 (previous v1.5.0)"
expect_on v1.3.0
expect_backup v1.5.0-to-v1.3.0
end_case

start_case "running job: the deploy waits until it finishes"
psql_live <<< "INSERT INTO operation_job VALUES ('busy', 'RUNNING');"
(
  sleep 6
  psql_live <<< "UPDATE operation_job SET status = 'SUCCEEDED' WHERE id = 'busy';"
) > /dev/null 2>&1 &
BG_PID=$!
deploy v1.5.0
wait "$BG_PID" || true
BG_PID=""
expect_rc 0
expect_out "Waiting for 1 running operation job(s)"
expect_out "Deployed v1.5.0 (previous v1.3.0)"
grep -qF "Warning:" <<< "$ERR" && fail "unexpected warning: $ERR"
expect_on v1.5.0
end_case

start_case "running job past DEPLOY_JOB_WAIT: warns and continues; pruning keeps the last 2 versions"
psql_live <<< "UPDATE operation_job SET status = 'RUNNING' WHERE id = 'busy';"
run env DEPLOY_JOB_WAIT=2 "$DEPLOY" v1.6.0
psql_live <<< "DELETE FROM operation_job WHERE id = 'busy';"
expect_rc 0
expect_err "Warning: 1 operation job(s) still running after 2 s; continuing"
expect_out "Deployed v1.6.0 (previous v1.5.0)"
expect_on v1.6.0
expect_history_last v1.6.0
tags="$(docker image ls --format '{{.Repository}}:{{.Tag}}' | { grep -F "$PREFIX/" || true; } | sed 's/.*://' | sort -u | tr '\n' ' ')"
[[ "$tags" == "v1.5.0 v1.6.0 " ]] || fail "local image versions '$tags', expected 'v1.5.0 v1.6.0 '"
end_case

start_case "target compose is used for the pull: v1.7.0's new worker image is pulled before the backup"
log_mark
deploy v1.7.0
expect_rc 0
expect_out "Deployed v1.7.0 (previous v1.6.0)"
expect_on v1.7.0
pull_line="$(log_since | { grep -n 'arquita-worker-next' || true; } | head -n 1 | cut -d: -f1)"
backup_line="$(log_since | { grep -n 'Backup written' || true; } | head -n 1 | cut -d: -f1)"
[[ -n "$pull_line" && -n "$backup_line" && "$pull_line" -lt "$backup_line" ]] \
  || fail "worker-next pulled at log line '${pull_line}', backup at '${backup_line}'"
[[ ! -e "$DROOT/docker/.compose.target.yml" ]] || fail "docker/.compose.target.yml was left"
end_case

start_case "smoke URL fails: exit 3, rolled back to v1.7.0"
deploy v2.1.0
expect_rc 3
expect_err "Check failed: http://127.0.0.1:$APP_PORT/ answered"
expect_err "Rolled back to v1.7.0"
expect_on v1.7.0
end_case

start_case "checkout fails during the switch: reported, rolled back"
echo "# local edit" >> "$DROOT/docker/Caddyfile"
deploy v1.8.0
git -C "$DROOT" checkout -q -- docker/Caddyfile
expect_rc 3
expect_err "Switching to v1.8.0 failed: git checkout"
expect_err "Rolled back to v1.7.0"
grep -qF "applied new migrations" <<< "$ERR" && fail "reported as new migrations"
expect_on v1.7.0
end_case

start_case "checkout fails for a target with new migrations: nothing started, rolled back"
echo "# local edit" >> "$DROOT/docker/Caddyfile"
deploy v1.8.1
git -C "$DROOT" checkout -q -- docker/Caddyfile
expect_rc 3
expect_err "Switching to v1.8.1 failed: git checkout"
expect_err "Rolled back to v1.7.0"
grep -qF "applied new migrations" <<< "$ERR" && fail "reported as new migrations"
expect_on v1.7.0
started="$(docker ps -a --filter "label=com.docker.compose.project=$ID" --format '{{.Image}}' | { grep -c ':v1\.8\.1$' || true; })"
[[ "$started" == 0 ]] || fail "$started containers of v1.8.1 were created"
end_case

start_case "deploy-ssh.sh: broken older version rolls back with the Caddyfile restored, exit 3 streamed"
caddy_before="$(started_at caddy)"
ssh_deploy "deploy v1.2.0 --across-migrations"
expect_rc 3
expect_out "Switching to v1.2.0..."
expect_out "Rolled back to v1.7.0"
expect_on v1.7.0
grep -qF "# changed in v1.3.0" "$DROOT/docker/Caddyfile" || fail "Caddyfile not restored to v1.7.0's"
[[ "$(started_at caddy)" != "$caddy_before" ]] || fail "caddy was not restarted"
end_case

start_case "deploy-ssh.sh: exit 1 and same-version redeploy exit 0, both streamed"
ssh_deploy "deploy v9.9.9"
expect_rc 1
expect_out "Tag v9.9.9 not found on origin"
ssh_deploy "deploy v1.7.0"
expect_rc 0
expect_out "Deployed v1.7.0 (previous v1.7.0)"
expect_on v1.7.0
expect_backup v1.7.0-to-v1.7.0
end_case

start_case "dropped SSH session: the deploy still finishes"
log_mark
setsid env SSH_ORIGINAL_COMMAND="deploy v1.8.0" "$DROOT/docker/scripts/deploy-ssh.sh" > "$TMP/ssh-out" 2>&1 &
CLIENT=$!
wait_log "Backup written" 120 || fail "no backup line in deploy.log"
kill -TERM -- "-$CLIENT" 2>/dev/null || true
wait "$CLIENT" 2>/dev/null || true
wait_log "Deployed v1.8.0 (previous v1.7.0)" 120 || fail "the deploy did not finish after the session was dropped"
lock_free 60 || fail "the deploy lock is still held"
expect_on v1.8.0
expect_history_last v1.8.0
end_case

start_case "bootstrap from a version without deploy scripts: rollback note, previous images kept"
git -C "$DROOT" checkout -q --detach v0.9.0
sed -i 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=v0.9.0/' "$DROOT/docker/prod.env"
"${TC[@]}" up -d >"$TMP/setup-up.log" 2>&1 || { cat "$TMP/setup-up.log" >&2; exit 1; }
wait_healthy app
git -C "$DROOT" checkout -q --detach v1.2.0
deploy v1.2.0
expect_rc 3
expect_err "Rolled back to v0.9.0"
expect_err "Note: v0.9.0 predates automatic deploy; deploy the next release by hand."
expect_on v0.9.0
git -C "$DROOT" checkout -q --detach v1.1.0
deploy v1.1.0
expect_rc 0
expect_out "Deployed v1.1.0 (previous v0.9.0)"
expect_on v1.1.0
has_images v0.9.0
end_case

echo "Cases took $((SECONDS - SUITE_START)) s"
if [[ "$FAILURES" -gt 0 ]]; then
  echo "$FAILURES case(s) failed"
  exit 1
fi
echo "All deploy cases passed"
