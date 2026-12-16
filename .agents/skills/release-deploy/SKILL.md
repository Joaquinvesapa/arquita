---
name: release-deploy
description: "Trigger: new release, release, deploy to production, sacar una release, nueva versión, deployar, tag de versión, rollback production. Release development to main, tag it and follow the GitHub deploy step by step."
license: Apache-2.0
metadata:
  author: "joaquinvesapa"
  version: "1.0"
---

## Activation Contract

Use whenever the maintainer wants a new release, a production deploy or a production rollback.
GitHub deploys the tag (`release.yml`); this skill only creates the issue, PR, merge and tag from
the maintainer's machine and follows the runs. Talk to the user in their language; GitHub
artifacts (issue, PR, tag, comments) in English. Human runbook: `docs/releasing.md`.

## Hard Rules

- Ask **once**: one `ask_user_choice` after the plan. No more questions unless something fails.
- Never continue past a failed step: stop and report the exact error.
- Never force-push, move or delete tags.
- Never read or print secrets or env files (`docker/prod.env`, `.env*`, `/secrets` endpoints).
- Never SSH to the server. Never run a database restore.
- Never merge into `main` with squash: always `gh pr merge <pr> --merge`.
- Never skip waiting for a workflow; never retry a failed deploy blindly.

## Decision Gates

| Condition                                                | Action                                                    |
| -------------------------------------------------------- | --------------------------------------------------------- |
| `gh auth status` account is not `Joaquinvesapa`          | Stop                                                      |
| No commits in `vLAST..origin/development`                | Stop: nothing to release                                  |
| Latest `ci` push run on `development` head in progress   | Wait for it (`gh run watch`, background), then re-check   |
| Latest `ci` push run on `development` head not `success` | Stop                                                      |
| Open `release` issue or open PR to `main`                | Stop, report it                                           |
| Audit differs from expected                              | Stop, report the difference                               |
| `AUTO_DEPLOY` is not `true`                              | Stop and ask: the tag would publish but not deploy        |
| New keys in `docker/prod.env.example`                    | Include in the plan: user confirms they are on the server |
| New migrations                                           | Plan says: no automatic rollback for this release         |
| `docker/Caddyfile` changed                               | Plan says: Caddy restarts                                 |

## Execution Steps

### 1. Preflight (read-only, before asking)

```bash
gh auth status                                   # active account Joaquinvesapa
git fetch --tags origin
LAST=$(git describe --tags --abbrev=0 origin/main)
git log --format='%h %s' "$LAST..origin/development"
gh run list --workflow ci.yml --branch development --event push --limit 1 --json headSha,status,conclusion
git rev-parse origin/development                 # must equal headSha, conclusion success
gh issue list --label release --state open
gh pr list --base main --state open
# audit
gh api repos/Joaquinvesapa/arquita/collaborators -q '.[].login'       # only Joaquinvesapa
gh api repos/Joaquinvesapa/arquita/rulesets -q '.[] | select(.target=="tag") | {id,name,enforcement}'
gh api repos/Joaquinvesapa/arquita/rulesets/<id> -q '{enforcement, include: .conditions.ref_name.include, bypass: .bypass_actors}'
# expect: active, ["refs/tags/v*"], only {actor_type RepositoryRole, actor_id 5}
gh api repos/Joaquinvesapa/arquita/environments/production/deployment-branch-policies -q '.branch_policies[] | {name,type}'  # v*, tag
gh variable list                                 # AUTO_DEPLOY true
# impact
git diff --name-only "$LAST..origin/development" -- packages/db/prisma/migrations
git diff --name-only "$LAST..origin/development" -- docker/Caddyfile 'docker/*.Dockerfile'
git diff "$LAST..origin/development" -- docker/prod.env.example   # added key names only
```

### 2. Version proposal

1. Parse the subjects from `git log "$LAST..origin/development"` (and bodies for `BREAKING CHANGE`).
2. Any `!:`, `BREAKING CHANGE` or `feat` → recommended = next minor (`v0.6.0` → `v0.7.0`);
   alternative = next patch; if breaking, also offer `v1.0.0`.
3. Otherwise (only `fix`, `perf`, `refactor`, `docs`, `chore`, `test`, `build`, `ci`) →
   recommended = next patch; alternative = next minor.
4. Custom answer: must match `^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`, be greater
   than `$LAST` and not exist (`git ls-remote --tags origin "refs/tags/$V"` empty). If invalid,
   say why and ask again with the same options.

### 3. Single confirmation

Show a short plan: last version, included PRs (subjects with `#N`), impact (migrations, Caddyfile,
new env keys, Dockerfiles). Then one `ask_user_choice` with the version options (recommended
first) and a custom answer allowed. Choosing a version is the go-ahead for every step below.

### 4. Release

```bash
V=vX.Y.Z
gh issue create --title "release: $V" --label release --body "<body below>"
gh pr create --base main --head development --title "release: $V" --body "Closes #<issue>"
gh pr checks <pr> --watch                        # background; resume when it ends
gh pr merge <pr> --merge
git fetch origin main
git rev-parse origin/main                        # must equal:
gh pr view <pr> --json mergeCommit -q .mergeCommit.oid
git tag -a "$V" <sha> -m "$V"
git push origin "$V"
gh run list --workflow release.yml --branch "$V" --limit 1 --json databaseId -q '.[0].databaseId'
gh run watch <run-id> --exit-status             # background; resume when it ends
gh run view <run-id> --json jobs -q '.jobs[] | {name, conclusion}'
```

Issue body, like `.github/ISSUE_TEMPLATE/release.yml`: `### Version` (`$V`), `### What it includes`
(PR list), `### Steps` (the template checklist). If the run does not appear yet, wait a few
seconds and list again. Run every wait in the background and continue when it completes.

### 5. Outcome

| Result                                            | Do                                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `deploy` success                                  | Check URLs (below); close the issue with a summary comment; `git -C <development checkout> pull` only if it is clean                |
| `Deploy of vX failed; production was rolled back` | Report: production runs the previous version; `gh run view <run-id> --log-failed`; point to `/opt/arquita/deploy.log`. Do not retry |
| Any other failure                                 | Stop; report the exact error and `docs/deploy.md#troubleshooting`                                                                   |

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://arquita.com.ar                          # 200
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://www.arquita.com.ar      # 301 https://arquita.com.ar/
curl -s -o /dev/null -w '%{http_code}\n' https://app.arquita.com.ar/login                # 200
gh issue close <issue> --comment "Released $V. Run: <url>. Checks: <codes>."
```

## Rollback

When the user asks, or after a failure and they choose it:

```bash
gh workflow run release.yml --ref vPREV
sleep 10                                         # the dispatched run takes a moment to appear
gh run list --workflow release.yml --event workflow_dispatch --limit 1 --json databaseId -q '.[0].databaseId'
gh run watch <run-id> --exit-status              # background
```

- `-f across_migrations=true` only after explaining expand/contract and an explicit yes.
- Versions before `v0.6.0` are manual: point to `docs/deploy.md#rollback`; do not run them.
- Database restore: never; point to `docs/deploy.md#restore-runbook`.

## Output Contract

End with: version, PRs included, issue and PR numbers, each run (`ci`/`pr-policy` on the PR,
`release` jobs `tag`, `publish (x5)`, `deploy`) with its result and URL, URLs checked with status
codes, and whether the issue was closed. On failure: the failed step, exact error and the state of
production (unchanged, rolled back or stopped).

## References

- `docs/releasing.md`: runbook, controls, audit.
- `docs/deploy.md#automatic-deploy`, `#rollback`, `#troubleshooting`, `#restore-runbook`.
- `CONTRIBUTING.md#releases`, `.github/workflows/release.yml`, `.github/ISSUE_TEMPLATE/release.yml`.
