#!/usr/bin/env bash
# Deploys a published release tag to this server: preflight, pre-deploy backup,
# switch, health checks, automatic app rollback when the target added no migrations.
# Usage:
#   docker/scripts/deploy.sh vX.Y.Z [--across-migrations]
#   --across-migrations   allow a target that lacks migrations the running version has
# Exit codes: 0 deployed; 1 failed (nothing changed, or no working rollback);
#             2 usage; 3 failed and rolled back to the previous version.
# Env: COMPOSE_ENV_FILE (default docker/prod.env), COMPOSE_OVERRIDE (tests only),
#      DEPLOY_REMOTE (origin), DEPLOY_MIN_FREE_MB (3072), DEPLOY_JOB_WAIT (900 s),
#      DEPLOY_HEALTH_TIMEOUT (240 s), DEPLOY_WORKER_WINDOW (20 s), DEPLOY_KEEP_VERSIONS (3),
#      DEPLOY_LOCK_TIMEOUT (60 s), DEPLOY_SMOKE_URLS (default: https://$DOMAIN_APP/login
#      and https://$DOMAIN_LANDING/ through 127.0.0.1), ARQUITA_IMAGE_PREFIX (tests only).
# Output is also appended to deploy.log at the repo root; successful deploys to .deploy-history.
# The script checks out other tags while it runs: everything lives in functions defined
# before main runs, and the last line exits right after main.
set -euo pipefail

USAGE="Usage: deploy.sh vX.Y.Z [--across-migrations]"
TAG_RE='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${COMPOSE_ENV_FILE:-docker/prod.env}"
REMOTE="${DEPLOY_REMOTE:-origin}"
DEPLOY_MIN_FREE_MB="${DEPLOY_MIN_FREE_MB:-3072}"
DEPLOY_JOB_WAIT="${DEPLOY_JOB_WAIT:-900}"
DEPLOY_HEALTH_TIMEOUT="${DEPLOY_HEALTH_TIMEOUT:-240}"
DEPLOY_WORKER_WINDOW="${DEPLOY_WORKER_WINDOW:-20}"
DEPLOY_KEEP_VERSIONS="${DEPLOY_KEEP_VERSIONS:-3}"
DEPLOY_LOCK_TIMEOUT="${DEPLOY_LOCK_TIMEOUT:-60}"
HISTORY="$ROOT/.deploy-history"
STARTED=0
LOG_PIDS=()
# prod.env decides the running version; only the pull passes the target explicitly.
unset ARQUITA_VERSION

COMPOSE=(docker compose -f docker/compose.prod.yml)
[[ -n "${COMPOSE_OVERRIDE:-}" ]] && COMPOSE+=(-f "$COMPOSE_OVERRIDE")
COMPOSE+=(--env-file "$ENV_FILE")

warn() { echo "$*" >&2; }
die() {
  echo "$*" >&2
  exit 1
}
usage() {
  echo "$USAGE" >&2
  exit 2
}

# Prints KEY's value from prod.env. Never `source` the secrets file.
env_value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
set_version() { sed -i "s/^ARQUITA_VERSION=.*/ARQUITA_VERSION=$1/" "$ENV_FILE"; }
tag_ref() { echo "refs/tags/$1^{commit}"; }

start_log() {
  exec 3>&1 4>&2
  exec > >(tee -a "$ROOT/deploy.log")
  LOG_PIDS+=("$!")
  exec 2> >(tee -a "$ROOT/deploy.log" >&2)
  LOG_PIDS+=("$!")
  trap finish_log EXIT
  echo "== $(date -u +%Y-%m-%dT%H:%M:%SZ) deploy $* =="
}
# Lets the tee processes flush before the script exits.
# shellcheck disable=SC2329 # EXIT trap
finish_log() {
  local rc=$?
  exec 1>&3 2>&4
  wait "${LOG_PIDS[@]}" 2> /dev/null || true
  exit "$rc"
}

take_lock() {
  exec 7> "$ROOT/.deploy.lock"
  flock -w "$DEPLOY_LOCK_TIMEOUT" 7 || die "Another deploy is running (lock $ROOT/.deploy.lock)"
}

# Pulls the target's images using the target's compose file, extracted next to the
# current one so relative paths resolve the same way.
pull_target() {
  local file="docker/.compose.target.yml" rc=0 target=()
  git show "$(tag_ref "$1"):docker/compose.prod.yml" > "$file" || {
    rm -f "$file"
    return 1
  }
  target=(docker compose -f "$file")
  [[ -n "${COMPOSE_OVERRIDE:-}" ]] && target+=(-f "$COMPOSE_OVERRIDE")
  target+=(--env-file "$ENV_FILE")
  ARQUITA_VERSION="$1" "${target[@]}" pull migrate app landing worker || rc=$?
  rm -f "$file"
  return "$rc"
}

has_deploy_script() { git cat-file -e "refs/tags/$1:docker/scripts/deploy.sh" 2> /dev/null; }

# migrations_of <tag>: migration directory names in that release, sorted.
migrations_of() {
  { git ls-tree "refs/tags/$1:packages/db/prisma/migrations" 2> /dev/null || true; } \
    | awk '$2 == "tree" { print $4 }' | sort
}

check_disk() {
  local dir free
  dir="$(docker info -f '{{.DockerRootDir}}' 2> /dev/null || true)"
  [[ -n "$dir" && -d "$dir" ]] || dir="$ROOT"
  free="$(df -Pm "$dir" | awk 'NR == 2 { print $4 }')"
  [[ "$free" -ge "$DEPLOY_MIN_FREE_MB" ]] \
    || die "Not enough disk space: ${free} MB free on $dir, need $DEPLOY_MIN_FREE_MB MB (DEPLOY_MIN_FREE_MB)"
}

# Names only: values in prod.env are secrets.
check_env_keys() {
  local tag="$1" key missing=()
  while IFS= read -r key; do
    grep -q "^$key=" "$ENV_FILE" || missing+=("$key")
  done < <(git show "$(tag_ref "$tag"):docker/prod.env.example" | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p')
  [[ ${#missing[@]} -eq 0 ]] \
    || die "Missing keys in $ENV_FILE (from $tag docker/prod.env.example): ${missing[*]}"
}

running_jobs() {
  # shellcheck disable=SC2016 # expands inside the container
  "${COMPOSE[@]}" exec -T postgres sh -c \
    'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAq -c "SELECT count(*) FROM operation_job WHERE status = '\''RUNNING'\''"'
}

# Waits for running operation jobs up to DEPLOY_JOB_WAIT; then the worker's graceful
# shutdown requeues them.
wait_for_jobs() {
  local n waited=0 step
  while :; do
    if ! n="$(running_jobs 2> /dev/null)" || ! [[ "$n" =~ ^[0-9]+$ ]]; then
      warn "Warning: could not count running operation jobs; continuing"
      return 0
    fi
    [[ "$n" -gt 0 ]] || return 0
    if [[ "$waited" -ge "$DEPLOY_JOB_WAIT" ]]; then
      warn "Warning: $n operation job(s) still running after $DEPLOY_JOB_WAIT s; continuing"
      return 0
    fi
    step=$((DEPLOY_JOB_WAIT - waited))
    [[ "$step" -gt 15 ]] && step=15
    echo "Waiting for $n running operation job(s)..."
    sleep "$step"
    waited=$((waited + step))
  done
}

container_id() { "${COMPOSE[@]}" ps -a -q "$1" 2> /dev/null | head -n 1; }

check_healthy() {
  local svc="$1" id status="missing" deadline=$((SECONDS + DEPLOY_HEALTH_TIMEOUT))
  while :; do
    id="$(container_id "$svc")"
    if [[ -n "$id" ]]; then
      status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2> /dev/null || echo missing)"
      [[ "$status" == healthy ]] && return 0
    fi
    if [[ "$SECONDS" -ge "$deadline" ]]; then
      warn "Check failed: $svc is $status after $DEPLOY_HEALTH_TIMEOUT s"
      return 1
    fi
    sleep 2
  done
}

check_worker() {
  local id before after
  id="$(container_id worker)"
  [[ -n "$id" ]] || {
    warn "Check failed: worker container not found"
    return 1
  }
  before="$(docker inspect -f '{{.State.Running}} {{.RestartCount}}' "$id" 2> /dev/null || true)"
  sleep "$DEPLOY_WORKER_WINDOW"
  after="$(docker inspect -f '{{.State.Running}} {{.RestartCount}}' "$id" 2> /dev/null || true)"
  if [[ "$before" != "true "* || "$after" != "$before" || "$(container_id worker)" != "$id" ]]; then
    warn "Check failed: worker not stable over $DEPLOY_WORKER_WINDOW s (running/restarts: '$before' -> '$after')"
    return 1
  fi
}

check_migrate() {
  local id state
  id="$(container_id migrate)"
  state="$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$id" 2> /dev/null || echo missing)"
  [[ "$state" == "exited 0" ]] || {
    warn "Check failed: migrate is '$state', expected 'exited 0'"
    return 1
  }
}

check_smoke() {
  local urls=() resolve=() url host code i
  if [[ -n "${DEPLOY_SMOKE_URLS:-}" ]]; then
    read -r -a urls <<< "$DEPLOY_SMOKE_URLS"
  else
    urls=("https://$(env_value DOMAIN_APP)/login" "https://$(env_value DOMAIN_LANDING)/")
    for url in "${urls[@]}"; do
      host="${url#https://}"
      resolve+=(--resolve "${host%%/*}:443:127.0.0.1")
    done
  fi
  for url in "${urls[@]}"; do
    for i in 1 2 3; do
      code="$(curl -sS -o /dev/null -w '%{http_code}' -m 15 "${resolve[@]}" "$url" 2> /dev/null || true)"
      [[ "$code" =~ ^[23][0-9][0-9]$ ]] && break
      [[ "$i" -lt 3 ]] && sleep 3
    done
    [[ "$code" =~ ^[23][0-9][0-9]$ ]] || {
      warn "Check failed: $url answered '$code'"
      return 1
    }
  done
}

run_checks() {
  check_migrate || return 1
  check_healthy app || return 1
  check_healthy landing || return 1
  check_worker || return 1
  check_smoke || return 1
  echo "Checks passed"
}

switch_failed() {
  warn "Switching to $1 failed: $2"
  return 1
}

# activate <version> <restart_caddy 0|1>: checkout, set the version, start, check.
# STARTED=1 once containers of <version> may have run (and applied its migrations).
activate() {
  local v="$1"
  STARTED=0
  echo "Switching to $v..."
  git checkout -q --detach "$(tag_ref "$v")" || switch_failed "$v" "git checkout" || return 1
  set_version "$v" || switch_failed "$v" "setting ARQUITA_VERSION in $ENV_FILE" || return 1
  STARTED=1
  "${COMPOSE[@]}" up -d || switch_failed "$v" "docker compose up" || return 1
  if [[ "$2" == 1 ]]; then
    echo "docker/Caddyfile changed: restarting caddy"
    "${COMPOSE[@]}" restart caddy || switch_failed "$v" "caddy restart" || return 1
  fi
  run_checks
}

# prune_images <target> <previous>: drops local release image tags outside the last
# DEPLOY_KEEP_VERSIONS deployed versions, always keeping the target and the previous one.
# Only our release tags: other images on the host (dangling or not) are never touched.
prune_images() {
  local prefix="${ARQUITA_IMAGE_PREFIX:-ghcr.io/joaquinvesapa}" keep ref
  keep=" $1 $2 $(awk '{ print $2 }' "$HISTORY" | tac | awk '!seen[$0]++' | head -n "$DEPLOY_KEEP_VERSIONS" | tr '\n' ' ')"
  while IFS= read -r ref; do
    [[ "${ref%:*}" == "$prefix"/arquita-* ]] || continue
    [[ "$keep" == *" ${ref##*:} "* ]] && continue
    if docker image rm "$ref" > /dev/null 2>&1; then
      echo "Removed image $ref"
    else
      warn "Warning: could not remove image $ref"
    fi
  done < <(docker image ls --format '{{.Repository}}:{{.Tag}}')
}

main() {
  local tag prev across=0 added removed new_migrations caddy_changed=0
  # (1) usage
  if [[ $# -eq 2 && "$2" == --across-migrations ]]; then
    across=1
  elif [[ $# -ne 1 ]]; then
    usage
  fi
  [[ "$1" =~ $TAG_RE ]] || usage
  tag="$1"

  cd "$ROOT"
  start_log "$@"
  # (2) one deploy at a time
  take_lock

  # (3) previous version
  [[ -f "$ENV_FILE" ]] || die "$ENV_FILE not found"
  prev="$(env_value ARQUITA_VERSION)"
  [[ -n "$prev" ]] || die "ARQUITA_VERSION is not set in $ENV_FILE"

  # (4) the tag must exist and be on main
  git fetch -q --tags --force "$REMOTE" || die "git fetch from $REMOTE failed"
  git rev-parse -q --verify "$(tag_ref "$tag")" > /dev/null || die "Tag $tag not found on $REMOTE"
  git merge-base --is-ancestor "$(tag_ref "$tag")" "refs/remotes/$REMOTE/main" \
    || die "Tag $tag is not on $REMOTE/main"
  git rev-parse -q --verify "$(tag_ref "$prev")" > /dev/null \
    || die "Previous version $prev (ARQUITA_VERSION in $ENV_FILE) is not a tag on $REMOTE"
  # The tree we switch to must be able to deploy the next release (and keep the forced command).
  has_deploy_script "$tag" || die "$tag predates automatic deploy: deploy it by hand (docs/deploy.md#rollback)"
  echo "Deploying $tag (previous $prev)"

  # (5) preflight
  check_disk
  check_env_keys "$tag"

  # (6) migrations
  added="$(comm -13 <(migrations_of "$prev") <(migrations_of "$tag") | tr '\n' ' ' | sed 's/ $//')"
  removed="$(comm -23 <(migrations_of "$prev") <(migrations_of "$tag") | tr '\n' ' ' | sed 's/ $//')"
  new_migrations="$added"
  if [[ -n "$removed" ]]; then
    [[ "$across" == 1 ]] || die "$tag lacks migrations that $prev has: $removed"
    warn "Warning: $tag lacks migrations that $prev has: $removed; continuing (--across-migrations)"
  fi
  [[ -n "$added" ]] && echo "New migrations in $tag: $added"

  # (7) pull first, with the target's compose file: a missing image stops here
  pull_target "$tag" || die "Images for $tag are not published"

  # (8) running operation jobs
  wait_for_jobs

  # (9) backup
  "$ROOT/docker/scripts/backup.sh" --predeploy "$prev-to-$tag" \
    || die "Pre-deploy backup failed: nothing was changed"

  # (10) + (11) switch and check
  git diff --quiet "$(tag_ref "$prev")" "$(tag_ref "$tag")" -- docker/Caddyfile || caddy_changed=1
  if activate "$tag" "$caddy_changed"; then
    # (13) success
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $tag" >> "$HISTORY"
    prune_images "$tag" "$prev"
    echo "Deployed $tag (previous $prev)"
    exit 0
  fi

  # (12) failure
  [[ "$tag" != "$prev" ]] || die "Checks failed for $tag, which was already the running version: nothing to roll back to"
  # Migrations only ran if the target's containers were started.
  [[ -z "$new_migrations" || "$STARTED" == 0 ]] \
    || die "Checks failed and $tag applied new migrations: not rolling back automatically (docs/deploy.md#rollback)"
  warn "Deploy of $tag failed: rolling back to $prev"
  if activate "$prev" "$caddy_changed"; then
    warn "Rolled back to $prev"
    has_deploy_script "$prev" \
      || warn "Note: $prev predates automatic deploy; deploy the next release by hand."
    exit 3
  fi
  die "Rollback to $prev also failed"
}

# shellcheck disable=SC2317 # reached only if main returns
{ main "$@"; exit; }
