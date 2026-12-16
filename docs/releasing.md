# How to release and deploy

How to take `development` to production: open the release issue and PR, merge to `main`, push the
`vX.Y.Z` tag and follow the GitHub Actions run that publishes the images and deploys them. For
the maintainer and for the agent that runs the [`release-deploy`](../.agents/skills/release-deploy/SKILL.md)
skill. What happens on the server lives in [`docs/deploy.md`](deploy.md#automatic-deploy).

## What happens

A release is a merge commit on `main` with a `vX.Y.Z` tag. Pushing the tag starts
`.github/workflows/release.yml`: `tag` checks the tag is `vX.Y.Z` on `main`, `publish` builds and
pushes the five images to GHCR, and `deploy` (environment `production`) connects over SSH and runs
`docker/scripts/deploy.sh vX.Y.Z` on the server, which backs up, switches and checks, and rolls back
by itself when the checks fail. GitHub deploys; the maintainer's machine only creates and pushes
the tag. Nobody SSHes to the server for a normal release.

```text
git push origin vX.Y.Z
  → tag      (vX.Y.Z, commit on main)
  → publish  (5 images → GHCR)
  → deploy   (SSH → deploy.sh vX.Y.Z → backup → up -d → checks → rollback on failure)
```

## Who can release and deploy

Only the maintainer (`Joaquinvesapa`). These GitHub controls enforce it:

| Control                                                                                                         | Why it matters                                                             |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Only collaborator: `Joaquinvesapa` (admin)                                                                      | `workflow_dispatch` (rollback, redeploy) needs write access                |
| Tag ruleset `release tags`: active, `refs/tags/v*`, restrict create/update/delete, bypass Repository admin only | Only the admin can create, move or delete a release tag; each tag deploys  |
| Environment `production`: deployment tag rule `v*`                                                              | The SSH key and host are only given to runs of a `v*` tag                  |
| Environment secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`                                                      | Dedicated key, forced command, pinned host key                             |
| Repository variable `AUTO_DEPLOY=true`                                                                          | The `deploy` job only runs when it is `true` ([kill switch](#kill-switch)) |
| Rulesets `development` and `main` (no bypass)                                                                   | Code reaches `main` only through a PR with green checks                    |

> ⚠️ Adding a collaborator with write or admin access, or adding anyone to the bypass list of
> `release tags`, gives that person deploy rights.

Audit (read-only):

```bash
gh api repos/Joaquinvesapa/arquita/collaborators -q '.[].login'           # → Joaquinvesapa
gh api repos/Joaquinvesapa/arquita/rulesets                               # → "release tags" (target tag, active)
gh api repos/Joaquinvesapa/arquita/rulesets/<id> \
  -q '{enforcement, include: .conditions.ref_name.include, rules: [.rules[].type], bypass: .bypass_actors}'
# → active, ["refs/tags/v*"], creation/update/deletion/non_fast_forward, bypass RepositoryRole 5 (admin)
gh api repos/Joaquinvesapa/arquita/environments/production/deployment-branch-policies \
  -q '.branch_policies[] | {name, type}'                                  # → {"name":"v*","type":"tag"}
gh variable list --env production    # → DEPLOY_HOST, DEPLOY_USER, NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_LANDING_URL
gh variable list                     # → AUTO_DEPLOY true
```

How the controls are set up: [`CONTRIBUTING.md`](../CONTRIBUTING.md#repo-configuration-reference)
and [`docs/deploy.md`](deploy.md#one-time-setup-for-automatic-deploy).

## Recommended: ask the agent

Ask the agent "sacar una release" or "deploy to production". The
[`release-deploy`](../.agents/skills/release-deploy/SKILL.md) skill runs the preflight and audit,
proposes the version, asks **once**, then runs every step below and waits for each workflow.

## Before you tag

- [ ] The latest `ci (push)` run on `development` is green.
- [ ] New keys in `docker/prod.env.example` are already in the server's `docker/prod.env`
      (otherwise `deploy.sh` stops in preflight).
- [ ] New migrations follow expand/contract (the previous version must work on the new schema).
      A release with new migrations is **not** rolled back automatically.
- [ ] `docker/Caddyfile` changes are expected: Caddy restarts.

```bash
git fetch --tags origin
LAST=$(git describe --tags --abbrev=0 origin/main)
git log --oneline "$LAST..origin/development"
git diff --name-only "$LAST..origin/development" -- packages/db/prisma/migrations docker/Caddyfile docker/prod.env.example 'docker/*.Dockerfile'
```

## Choosing the version

SemVer, `0.y.z` while pre-1.0, from the Conventional Commit subjects in
`git log vLAST..origin/development`:

| Commits include                                                        | Bump                                  | From `v0.6.0` |
| ---------------------------------------------------------------------- | ------------------------------------- | ------------- |
| Any `feat`, or any `!:` / `BREAKING CHANGE`                            | Minor (breaking also offers `v1.0.0`) | `v0.7.0`      |
| Only `fix`, `perf`, `refactor`, `docs`, `chore`, `test`, `build`, `ci` | Patch                                 | `v0.6.1`      |

A custom version must match `^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`, be greater than
the last tag and not exist yet.

## Step by step by hand

```bash
V=vX.Y.Z
# 1. Release issue (same as the Release template)
gh issue create --title "release: $V" --label release --body "<version, what it includes, steps>"
# 2. Release PR
gh pr create --base main --head development --title "release: $V" --body "Closes #<issue>"
# 3. Wait for pr-policy and ci
gh pr checks <pr> --watch
# 4. Merge with a merge commit (never squash)
gh pr merge <pr> --merge
# 5. Tag the merge commit
git fetch origin main
SHA=$(git rev-parse origin/main)          # must be the merge commit of the PR
gh pr view <pr> --json mergeCommit -q .mergeCommit.oid   # same SHA
git tag -a "$V" "$SHA" -m "$V"
git push origin "$V"
# 6. Follow the release run (tag, publish x5, deploy)
gh run list --workflow release.yml --branch "$V" --limit 1 --json databaseId -q '.[0].databaseId'
gh run watch <run-id> --exit-status
# 7. Close the release issue (PRs to main do not close issues)
gh issue close <issue> --comment "Released $V: <run URL>"
```

## Verifying

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://arquita.com.ar             # 200
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://www.arquita.com.ar   # 301 https://arquita.com.ar/
curl -s -o /dev/null -w '%{http_code}\n' https://app.arquita.com.ar/login   # 200
```

## When it fails

```bash
gh run view <run-id> --log-failed
```

| Run says                                                                   | State                                             | Next                                                                                      |
| -------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Deploy of vX failed; production was rolled back to the previous version.` | Rolled back: production runs the previous version | Read `/opt/arquita/deploy.log`, fix forward with a new release; do not retry the same tag |
| `Deploy of vX failed (exit N): ...`                                        | Stopped: read the message                         | Find it in [Troubleshooting](deploy.md#troubleshooting)                                   |
| `tag` or `publish` failed, `deploy` skipped                                | Nothing deployed                                  | Fix the cause; [Troubleshooting](deploy.md#troubleshooting)                               |
| Checks failed with new migrations                                          | Stopped, no automatic rollback                    | [Rollback](deploy.md#rollback): fix forward, forced rollback or restore                   |

Never move or delete a pushed tag: release a new version instead.

## Rollback

Redeploy the previous release (no build, about a minute; needs `AUTO_DEPLOY=true`):

```bash
gh workflow run release.yml --ref vPREVIOUS
gh run list --workflow release.yml --event workflow_dispatch --limit 1 --json databaseId -q '.[0].databaseId'
gh run watch <run-id> --exit-status
```

- Across new migrations: add `-f across_migrations=true` only when expand/contract makes it safe.
- Only `v0.6.0` and later can be rolled back this way; older tags are manual on the server.
- Details, limits and the database restore: [`docs/deploy.md#rollback`](deploy.md#rollback).

## Kill switch

```bash
gh variable set AUTO_DEPLOY --body false   # tags still publish images; nothing deploys
gh variable set AUTO_DEPLOY --body true    # deploys again
```
