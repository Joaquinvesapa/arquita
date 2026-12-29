# How we work in the repo

## Branches

| Branch        | Purpose                                      | How code gets in                          |
| ------------- | -------------------------------------------- | ----------------------------------------- |
| `development` | Default branch. Day-to-day integration.      | PR from a working branch, with squash.    |
| `main`        | Production. Every `vX.Y.Z` tag is a version. | PR from `development`, with merge commit. |

Nobody can push directly, force push or delete `development` or `main`, not even
the repo owner. Everything goes through a PR.

## Change flow

1. **Issue.** Create an issue (feature or bug) that says what needs to be achieved.
2. **Branch.** From an up-to-date `development`:
   `git switch development && git pull && git switch -c feat/<something>`.
   Prefixes: `feat/`, `fix/`, `chore/`, `docs/`, `refactor/`.
3. **Commits.** Conventional Commits, description in English, imperative mood,
   lowercase, no trailing period, no emojis (e.g. `feat(app): add client login form`).
4. **PR to `development`.** The description must contain `Closes #<issue>` (the
   template already includes it). The PR title is the commit message that ends
   up in `development`, so it also follows the commit rule above.
5. **Checks.** The PR can only be merged with the required checks green and the
   branch up to date with `development` (_Update branch_ button if it fell behind).
6. **Merge.** Squash. The branch is deleted automatically and the issue closes
   automatically.

## Stacked PRs

A change too big for one reviewable PR (over about 400 changed lines) goes as a
**stack**: GitHub's native stacked pull requests, where each PR targets the
branch of the PR below it and the bottom one targets `development`. Every layer
runs the required checks as if it targeted `development`, so a broken layer
shows up while the stack is open, not after the layers below it merge.

**One issue per feature.** Only the top PR closes it; the layers below
reference it without closing it, or merging the bottom layer would close the
issue and fail `pr-policy` on the rest.

| Layer                | Description starts with |
| -------------------- | ----------------------- |
| Below the top        | `Refs #<issue>`         |
| Top (or not a stack) | `Closes #<issue>`       |

Happy path (each layer is a normal commit on its own branch):

```bash
gh extension install github/gh-stack           # once per machine
gh stack init feat/<topic>-01                  # bottom layer, based on development
# ...commit...
gh stack add feat/<topic>-02                   # next layer on top
# ...commit...
gh stack submit --auto --open                  # push, open the PRs and create the stack
gh pr edit <pr> --title "<commit message>" --body "<Refs or Closes line + template>"
```

1. **Set every PR's title and description after `gh stack submit`.** This is
   also what runs `pr-policy` on the upper layers: GitHub does not run it when a
   PR joins a stack. A push or an edit to the description runs it again. Until
   then a PR keeps its previous result: a bottom PR that passed with `Closes`
   before joining a stack still shows green, and merging it would close the
   feature issue. Edit it to `Refs` and let the check run again. Confirm that a
   new `pr-policy` run started for every layer (`gh pr checks <pr>`): GitHub
   sometimes skips the run for an edit; edit the description again if so.
2. **Checks.** Each layer needs `pr-policy` and `ci` green, plus every layer
   below it. If `development` moved, use _Rebase stack_ on GitHub or
   `gh stack sync`, which rebases the layers and runs their checks again.
3. **Merge** from the bottom up with `gh stack merge <pr> --squash --yes`: it
   merges that PR and every unmerged PR below it, one squash commit each. Merge
   the whole stack at once (top PR) or part of it; the rest is rebased onto
   `development` automatically. Auto-merge does not work on stacks (GitHub
   rejects it), and `gh pr merge` fails on stacked PRs.

After a merge, the push run on `development` reuses the receipt of the merged
top PR (see [CI receipts](#ci-receipts)): there is one push run per merge, even
when several layers merge together. Background, live test and decisions:
[`odd/tasks/stacked-prs.md`](odd/tasks/stacked-prs.md).

## Releases

Full procedure, controls and rollback: [`docs/releasing.md`](docs/releasing.md). The agent runs
it with the [`release-deploy`](.agents/skills/release-deploy/SKILL.md) skill.

1. Create an issue with the **Release** template (`release: vX.Y.Z`).
2. Open a PR `development` → `main` with `Closes #<release issue>`.
3. Merge it with a **merge commit** (not squash: this keeps `main` and `development` from diverging).
4. Create the `vX.Y.Z` tag on that merge commit and push it
   (`git tag -a vX.Y.Z <merge-sha> -m vX.Y.Z && git push origin vX.Y.Z`). The push runs
   `release.yml`: it builds the five images, publishes them to GHCR and, when the
   repository variable `AUTO_DEPLOY` is `true`, deploys the tag to production
   ([`docs/deploy.md`](docs/deploy.md#automatic-deploy)). Only a
   `vX.Y.Z` tag on a commit of `main` publishes: tags that do not match `v*`
   do not start the workflow, and `v*` tags that are not `vX.Y.Z` (no leading
   zeros) on `main` fail it before any build.
5. Close the release issue by hand: PRs to `main` do not close issues
   automatically, because GitHub only does that on the default branch.

## Required checks

- **`pr-policy`** (`.github/workflows/pr-policy.yml`): the PR must close an open
  issue of this repo (`Closes`, `Fixes` or `Resolves #N`, on the same line;
  references inside code or HTML comments do not count). In a stack, a PR below
  the top must instead reference an open issue with `Refs #N` and must not close
  it; the check reads the stack from the GitHub API each time it runs (see
  [Stacked PRs](#stacked-prs)). Only `development` can
  go into `main`, and the issue must have the `release` label. It runs on
  `pull_request_target`: the rules are taken from the target branch, so a PR
  cannot change the version of the check that evaluates it. If a PR adds another
  job named `pr-policy`, it does not bypass the check: GitHub requires every run
  with that name to pass (verified). If you edit the PR description, the check
  reruns by itself; closing the issue afterwards does not rerun it. Tests:
  `pnpm test:github`.
- **`ci`** (`.github/workflows/ci.yml`): format, lint, typecheck, tests, tests
  of the `.github` and `scripts/` scripts, of the backups and of the deploy, and
  build. A PR to `development` runs the part that its files need (see
  [CI scopes](#ci-scopes)), on the code as it would look once merged. On push runs (after a merge)
  the job is named `ci (push)`: this way a push to `development` cannot satisfy
  the `ci` check of the release PR, which points to the same commit.

Not required: **`release`** (`.github/workflows/release.yml`) runs on PRs that
change `docker/*.Dockerfile`, `docker/compose.prod.yml`, `.dockerignore` or the
workflow itself, and builds the five images without pushing. On a release tag it
publishes them and deploys them (see [Releases](#releases)). Tag check tests: `pnpm test:github`.

### CI scopes

A PR to `development` runs one of three scopes. The highest one of all its files wins:

| Scope  | Files                                                                                                   | Runs                                              |
| ------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `docs` | `*.md` anywhere; `.html`, `.css` and `.json` inside `docs/`, `odd/` and `design/`                       | install and `pnpm fmt:check`                      |
| `code` | everything else                                                                                         | all, except `pnpm test:backups` and `test:deploy` |
| `full` | `docker/**` and `.github/**` (also their `.md`), and `.gitignore`, `.nvmrc`, `package.json` in the root | all                                               |

- **The files** are the ones that differ between `development` and the code under
  test, so a layer of a stack also counts the layers below it. A file that moves
  counts in both places.
- **Always `full`:** a PR to `main`, a push without a valid receipt, and a scope
  that cannot be determined.
- **Which one ran, and why:** the line `Alcance ...` in the step _Decide the scope_
  of the job `receipt`.

Script and tests: `.github/scripts/ci-scope.mjs`. Do not use `paths` or
`paths-ignore` for this: a required check that does not start stays pending.

### CI receipts

Every passing `ci` run uploads a **receipt** (artifact `ci-receipt`): the hash
of the Git _tree_ that was tested (`git rev-parse HEAD^{tree}`, the fingerprint
of the exact content), the scope that ran, the commit, the event, the PR and the run. It exists so
CI does not run twice on the same code:

- **After the merge to `development` or `main`:** the run finds the PR that
  produced the commit, the green `ci` run of that PR's last head, and its
  receipt. It computes the merged commit's tree and requires it to be **equal**
  to the receipt's (and the run, PR and head to match). If it matches, it
  finishes in seconds; if the receipt is missing or does not match, it runs the
  full CI. On `development` the receipt can have any scope, and the run records
  that same scope; on `main` it has to be `full`.
- **On the release PR (`development` → `main`):** it looks for the receipt of
  the green `development` run for that commit and compares it the same way.
  Since `main` only receives `development`, the tree is the same. The scope has to
  be `full`: when the last PR merged was `docs` or `code`, the release PR runs the
  full CI. If that run is
  still in progress (for example, because something entered `development` while
  the release PR was open), it waits up to 10 minutes before running the full CI.

The receipt is not looked up by its hash: it is reached through the commit's
origin and then compared. Script and tests: `.github/scripts/ci-receipt.mjs`.
Limit: a PR that modifies `ci.yml` or the `.github` scripts changes its own CI;
that is reviewed in the diff like any other change.

## Test and example data

This repo is public. Docs, tests and fixtures use **invented data only**: never the CUIT or the
name of a real person or company. The same goes for issues, PRs and commit messages.

If a real identifier gets in, replace it with an invented one in a normal PR. Do not repeat the
value, or say where it was, in the issue, the PR or the commit.

**Git history is not rewritten.** Identifiers that were replaced with placeholders are still in old
commits and in the diffs of the PRs that replaced them. The owner decided on 2026-12-28 to leave
them there, because a rewrite would mean:

- lifting the protection of `development` and `main`, which blocks force pushes;
- pushing the release tags again while `AUTO_DEPLOY` is on, and each tag push deploys to production;
- asking GitHub support to purge the refs of the PRs, which keep the old commits.

## Repo configuration (reference)

Lives in GitHub, not in the code. If it has to be redone:

- Public repo (rulesets on private repos require GitHub Pro).
- Default branch `development`. Squash merge and merge commit enabled; rebase
  disabled. Auto-merge and _Update branch_ enabled. Delete branches on merge.
- Actions: `GITHUB_TOKEN` read-only by default; PRs from forks need approval to
  run workflows.
- Rulesets `development` and `main`, no bypass: block deletion and force push,
  require a PR and the `pr-policy` and `ci` checks (from the GitHub Actions
  app). `development`: squash only, linear history and branch up to date.
  `main`: merge commit only; does not require an up-to-date branch because it
  only receives `development`.
- Tag ruleset `release tags` (pattern `v*`, bypass: Repository admin): restrict
  creations, updates and deletions, and block force pushes, so only the maintainer creates release tags
  (each one deploys to production).
- Environment `production`: tags `v*` only; variables `NEXT_PUBLIC_APP_URL`,
  `NEXT_PUBLIC_LANDING_URL`, `DEPLOY_HOST`, `DEPLOY_USER`; secrets
  `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`. Repository variable `AUTO_DEPLOY`
  (`true` enables deploys). Setup: [`docs/deploy.md`](docs/deploy.md#one-time-setup-for-automatic-deploy).
