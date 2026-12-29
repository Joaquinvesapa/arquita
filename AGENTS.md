# AGENTS.md

Working guide for AI agents and humans in `arquita`. Read it before any change. It
says what the project is, what it is built with, and the rules every change follows. Details
live in the linked docs; this file is the entry point.

## Rules at a glance

| Topic           | Rule                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| Docs language   | English. Applies to every doc that explains the system, how we work, or how to use it.                |
| Code language   | English: identifiers, comments, tests.                                                                |
| UI copy         | Rioplatense Spanish (the product's users are Argentine accountants).                                  |
| Commits         | Conventional Commits, English, imperative, lowercase, no trailing period, no emojis.                  |
| DB tables       | Plural, English, camelCase: `clients`, `users`, `clientsLogins`.                                      |
| UI work         | Follow the design system and design skills; propose a design and get it approved before implementing. |
| UI text         | Less text: labels, values, states, actions. Help text only if it prevents a mistake, one line.        |
| Workflow        | Issue → branch → PR to `development`. Any change to this workflow updates this file in the same PR.   |
| Chained PRs     | Native stacked PRs with `gh stack`: one issue per feature, `Refs` below the top, `Closes` on top.     |
| Parallel agents | Never touch another agent's checkout: work in your own `git worktree`, with `pnpm copy:up`.           |

## What this project is

A system for accountants in Argentina. Each accountant registers their clients with the
client's _clave fiscal_ (ARCA tax password) and runs **bulk operations**: headless automations
inside ARCA (Argentina's tax agency) over many clients at once. Each operation has its own page in
[`docs/arca/`](docs/arca/). A public landing page, on a separate domain, attracts new accountants.

**Goal:** an accountant runs one ARCA operation over many clients with a single action, with no
manual work per client; each accountant only sees their own account, clients and runs; and new
ARCA operations can be added one at a time without redesigning the system.

Product scope and requirements: [`docs/PRD.md`](docs/PRD.md).

## Architecture

```
apps/
  landing/   Next.js: public site (domain A, port 3000)
  app/       Next.js: the system: auth, clients, bulk operations (domain B, port 3001)
  worker/    Node: consumes the queue and runs ARCA operations with Playwright
packages/
  db/        Prisma 7: schema, migrations, client (Postgres)
  ui/        shadcn + design system (theme tokens in one file)
  arca/      ARCA operations: common interface, registry, login, typed errors
  crypto/    AES-256-GCM for clave fiscal storage
  config/    shared tsconfig
docker/      dev Postgres, production images and compose, Caddy, backups
docs/        PRD, deploy, infra roadmap, design system
scripts/     environment of a worktree (copy:up, copy:down)
design/      design directions and the design system board
odd/tasks/   task tracking for larger features
```

**How a bulk operation flows:** the accountant picks an operation and N clients → the app
creates one `OperationRun` and one `OperationJob` per client and person (target CUIT) → each job goes into **pg-boss**
(same Postgres, no Redis) → the **worker** takes the job, decrypts the clave fiscal in memory
only, opens a Chromium context, logs into ARCA and runs the operation → stores results and
files → recomputes the run status.

## Stack

Node 26 · pnpm 12 · Turborepo · Next.js 16 (App Router) · React 19 · TypeScript 7 ·
Tailwind CSS 4 · shadcn · oxlint · oxfmt · PostgreSQL 18 · Prisma 7 · Better Auth · pg-boss ·
Playwright · Vitest · Zod.

**Always pnpm.** npm and yarn are blocked by `devEngines` and `engine-strict`.

| Command           | Use it for                                          |
| ----------------- | --------------------------------------------------- |
| `pnpm dev`        | landing, app and worker in watch mode               |
| `pnpm check`      | fmt:check + lint + typecheck + test (run before PR) |
| `pnpm db:up`      | dev Postgres on `localhost:5433` (main checkout)    |
| `pnpm copy:up`    | own ports, databases and `.env` for a worktree      |
| `pnpm test:db`    | database tests, in a worktree with `copy:up`        |
| `pnpm db:migrate` | apply or create Prisma migrations                   |

Full setup and every script: [`README.md`](README.md).

## Naming

### Database tables

- Table names are **plural, English, camelCase**: `clients`, `users`, `clientsLogins`.
- Prisma models stay singular PascalCase and map to the table name:

  ```prisma
  model ClientLogin {
    // fields
    @@map("clientsLogins")
  }
  ```

- Postgres folds unquoted names to lowercase, so raw SQL and `pgcli` must quote them:
  `SELECT * FROM "clientsLogins";`.
- **Legacy:** current tables are singular snake_case (`client`, `arca_credential`,
  `operation_run`, `user`, ...). Renaming them is a dedicated migration with its own issue.
  Do not rename them inside unrelated PRs. Every new table follows the rule above.

### Branches and code

- Branch prefixes: `feat/`, `fix/`, `chore/`, `docs/`, `refactor/` (see
  [`CONTRIBUTING.md`](CONTRIBUTING.md)).
- New ARCA operation, one folder on each side, with the same id:
  - `packages/arca/src/operations/<id>/`: what it does in ARCA, with
    `defineOperation({ id, label, description, paramsSchema, retention, run })`. List:
    `packages/arca/src/registry.ts`.
  - `apps/app/src/gestiones/<id>/`: how the app shows, launches and reads it. Lists: `metas.ts`,
    `servers.ts` and `screens.ts` in `apps/app/src/gestiones/`.
- Outside those folders and lists, no code decides by operation: no `if` by id. What two
  gestiones share is a piece that both use (`gestiones/sistema-registral*.ts`).
- Before building one, follow the project skill
  [`.agents/skills/arca-new-service`](.agents/skills/arca-new-service/SKILL.md): read-only
  reconnaissance in ARCA under the safety rules, a screen map in `docs/arca/<id>.md`, then
  design and implementation.

## Commits

Conventional Commits, plain and neutral:

```
<type>(<optional scope>): <description>

<optional body: what and why>

<optional footer: Refs, BREAKING CHANGE>
```

- Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `build`, `ci`, `perf`.
- Scope: the app or package touched (`app`, `worker`, `arca`, `db`, `ui`, `crypto`) or the
  area (`ci`, `repo`, `odd`).
- Description in English, imperative mood, lowercase, no trailing period, no emojis.
- One commit per finished unit of work, with its tests and docs.
- The PR title is the squash commit message, so it follows the same format.
- Breaking change: `!` after the type/scope and a `BREAKING CHANGE:` footer.

Examples: `feat(app): add client login form`, `fix(worker): retry on browser crash`,
`docs: translate deploy guide to English`.

This rule overrides any personal or global commit skill that asks for another language.

## Documentation

All documentation is in **English**: docs that explain how the system works, how we work,
what the system does, and user manuals. UI copy quoted in docs stays in Spanish, with an
English gloss when it helps.

Every doc is written for two readers at once, a human and an agent:

1. **Lead with the answer.** First paragraph: what this doc covers and who it is for.
2. **Happy path first,** then details, edge cases and references.
3. **Scannable:** short sections, tables and checklists over long prose.
4. **Exact:** real commands, file paths and names an agent can run or open as written.
5. **One source of truth:** link to the doc that owns a topic instead of copying it.
6. **Updated with the change:** a PR that changes behavior, a command or a flow updates its
   docs in the same PR.

Two project skills carry these rules: [`write-docs`](.agents/skills/write-docs/SKILL.md) (when docs
are updated and how an audit reports what it finds) and
[`natural-writing`](.agents/skills/natural-writing/SKILL.md) (writing rules for docs, PRs, issues
and messages).

| Doc                                                                    | Owns                                           |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| [`README.md`](README.md)                                               | setup, scripts, database, conventions          |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)                                   | branches, issues, PRs, releases, CI, test data |
| [`docs/PRD.md`](docs/PRD.md)                                           | product requirements                           |
| [`docs/deploy.md`](docs/deploy.md)                                     | deployment and operations                      |
| [`docs/releasing.md`](docs/releasing.md)                               | release and production deploy procedure        |
| [`docs/infra-roadmap.md`](docs/infra-roadmap.md)                       | infrastructure stages                          |
| [`docs/design-system.md`](docs/design-system.md)                       | design system for humans                       |
| [`docs/landing.md`](docs/landing.md)                                   | how the public landing is built                |
| [`docs/arca-automation-research.md`](docs/arca-automation-research.md) | legal framework and behavior profile in ARCA   |
| [`design/system.md`](design/system.md)                                 | design tokens for design tooling               |
| `docs/arca/<operation>.md`                                             | ARCA screen map of one operation               |
| `odd/tasks/<feature>.md`                                               | specs, tasks and log of a larger feature       |

## UI design

1. **Respect the design system.** Tokens live in `packages/ui/src/styles/globals.css`; use the
   Tailwind classes that map to them, never loose hex values. Build with `@arquita/ui`
   components. Reference: [`docs/design-system.md`](docs/design-system.md).
2. **Use the design skills:** `gentle-design` (design directions under `design/<slug>/`),
   `gentle-ui-design` (UX quality) and `design-taste-frontend` (visual taste, mainly for the
   landing page). If a skill conflicts with the design system, the design system wins.
3. **Less text.** No subtitles that restate the title, no descriptions of how the app or ARCA
   works, no repeated facts; a status is a badge, not a sentence. Helper text only when it
   prevents a mistake, one line. Rules and examples:
   [`docs/design-system.md`](docs/design-system.md#ui-copy-less-text).
4. **Back arrow on nested pages.** A nested page has a back arrow left of its title that goes to
   the parent route; top-level pages have none. Rules:
   [`docs/design-system.md`](docs/design-system.md#navigation).
5. **Propose before building.** Before implementing a new screen or a visible UI change,
   create a design under `design/<slug>/`, show it, and wait for the user's approval.

`design-taste-frontend` is installed globally at `~/.agents/skills/design-taste-frontend/`
(not in this repo: it weighs about 40 MB). If it is missing, ask the maintainer.

## Workflow: issues, branches, PRs

Summary (full rules and required checks: [`CONTRIBUTING.md`](CONTRIBUTING.md)):

1. Open an issue (feature or bug).
2. Branch from an up-to-date `development` with a prefix from [Naming](#branches-and-code).
3. Commit following [Commits](#commits).
4. Open a PR to `development` with `Closes #<issue>`; the checks `pr-policy` and `ci` must pass.
   `ci` runs only what the changed files need ([CI scopes](CONTRIBUTING.md#ci-scopes)).
5. Squash merge. Releases go `development` → `main` with a merge commit and a `vX.Y.Z` tag;
   pushing the tag builds and publishes the images to GHCR and deploys them to production
   (`release.yml`, when the repository variable `AUTO_DEPLOY` is `true`). Releases and production
   deploys follow the [`release-deploy`](.agents/skills/release-deploy/SKILL.md) skill
   ([`docs/releasing.md`](docs/releasing.md)).

**Chained PRs are native stacks** (full steps: [`CONTRIBUTING.md`](CONTRIBUTING.md#stacked-prs)):

- Build them with `gh stack init`, `gh stack add` and `gh stack submit --auto --open`; never
  open a chain of PRs against each other's branches by hand (those layers get no checks).
- One issue per feature: layers below the top start their description with `Refs #<issue>`,
  only the top PR has `Closes #<issue>`.
- After `gh stack submit`, set each PR's title and description with `gh pr edit`: that also
  runs `pr-policy` on the upper layers, which GitHub does not run when a PR joins a stack.
- Merge with `gh stack merge <pr> --squash --yes`. Auto-merge and `gh pr merge` do not work on
  stacked PRs.

No direct pushes, force pushes or branch deletion on `development` or `main`.

**Keep this file current:** any change to how we handle PRs, issues, GitHub workflows, checks,
templates or releases updates this section (and `CONTRIBUTING.md`) in the same PR, so the next
agent follows the new process.

## Task board

The owner's ideas and tasks are on a private Trello board: [Arquita](https://trello.com/b/EzGHsaV3/arquita).

- Lists: **Ideas** → **Por hacer** (to do) → **En curso** (in progress) → **A revisar** (to review)
  → **Listo** (done).
- The owner and their orchestrator keep it up to date. Any other agent does not create, move or edit
  cards unless the user asks.
- Cards follow the project skill [`trello-cards`](.agents/skills/trello-cards/SKILL.md).
- It does not replace the workflow above: every change still needs its issue and its PR.
- This repository is public: do not copy private content from the board into issues, PRs or docs.

## Working alongside other agents

Several agents may work on this repo at once. Never switch branches, stash, reset or edit files
in a checkout another agent is using. Start your own worktree from `development`:

```bash
git fetch origin
git worktree add ../arquita-<topic> -b <prefix>/<topic> origin/development
git -C ../arquita-<topic> branch --unset-upstream   # avoid pushing to development by mistake
cd ../arquita-<topic> && pnpm copy:up               # its own ports, databases and .env
```

`pnpm copy:up` leaves the worktree ready for `pnpm dev`, `pnpm check` and `pnpm test:db` (the
database tests, which `pnpm check` skips), and prints its addresses and an account. Never use the
database of the main checkout (port 5433), and never copy its `.env`: the copy does not need it.
The worker of a copy is off (`ARCA_WORKER=off` in its `.env`): what you launch waits in the queue.
Turn it on only when the user asks to use the real ARCA from that copy, and with no other worker
running: one session at a time. Details:
[`README.md`](README.md#several-copies-at-the-same-time).

After the PR merges, remove its data and then the worktree:

```bash
pnpm copy:down
git worktree remove ../arquita-<topic>
```

## Security

- A clave fiscal is only stored encrypted with `@arquita/crypto` (`aad` = client id). It is
  never logged and never sent back to the browser.
- `proxy.ts` only does an optimistic redirect; every page and server action validates the
  session with `getAuth().api.getSession(...)`.
- Never read, print or commit `.env` files or other secrets.
- Docs, tests and fixtures use invented data only, never real CUITs or names. Git history is not
  rewritten to remove old ones: [`CONTRIBUTING.md`](CONTRIBUTING.md#test-and-example-data).
