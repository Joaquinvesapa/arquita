# Arquita

A system for accountants: each accountant registers their clients with their
ARCA _clave fiscal_ (ARCA tax password) and runs **bulk operations**, meaning
headless automations inside ARCA across many clients at once. Each operation has
its own page in [`docs/arca/`](docs/arca/). It includes a public landing page,
on a separate domain, to attract accountants.

> What to build and in what order: [`docs/PRD.md`](docs/PRD.md).
> How to deploy: [`docs/deploy.md`](docs/deploy.md). Staged infrastructure plan:
> [`docs/infra-roadmap.md`](docs/infra-roadmap.md).

## Architecture

```
apps/
  landing/   Next.js — public site (domain A, port 3000)
  app/       Next.js — the system: auth, clients, bulk operations (domain B, port 3001)
  worker/    Node — consumes the queue and runs ARCA operations with Playwright
packages/
  db/        Prisma 7: schema, migrations and client (Postgres)
  ui/        shadcn + design system (theme tokens in a single file)
  arca/      ARCA operations: common interface, registry, login, typed errors
  crypto/    AES-256-GCM for the claves fiscales
  config/    shared tsconfig files
docker/      dev Postgres, production images and compose, Caddy, backups
docs/        PRD, deploy guide, design system, landing, ARCA screen maps
scripts/     environment of a worktree (copy:up, copy:down)
design/      design directions and the design system board
odd/         development task tracking
```

**How a bulk operation flows:** the accountant picks an ARCA operation and N
clients → the app creates an `OperationRun` and one `OperationJob` per client and person (target CUIT) →
it enqueues each job in **pg-boss**, which uses the same Postgres, no Redis →
the **worker** takes the job, decrypts the clave fiscal in memory only, opens a
Chromium context, logs in to ARCA and runs the operation → stores the result and
files → recalculates the status of the bulk operation.

## Stack

Node 26 LTS · pnpm 12 · Turborepo · Next.js 16 (App Router) · React 19 ·
TypeScript 7 · Tailwind CSS 4 · shadcn · oxlint · oxfmt · PostgreSQL 18 ·
Prisma 7 · Better Auth · pg-boss · Playwright · Vitest · Zod.

**Always pnpm.** npm and yarn are blocked by `devEngines` and `engine-strict`.

## Requirements

- Node 26 (`.nvmrc`) and pnpm 12 (`corepack enable` or mise).
- Docker with Docker Compose.

## Local setup

```bash
pnpm install
cp env.example .env                 # fill in CREDENTIALS_ENCRYPTION_KEY and BETTER_AUTH_SECRET:
                                    #   openssl rand -base64 32
pnpm db:up                          # Postgres 18 on localhost:5433
pnpm db:migrate                     # apply migrations
pnpm --filter @arquita/worker exec playwright install chromium   # once
pnpm --filter @arquita/app user:create --username <username>   # your user
pnpm dev                            # landing :3000, app :3001, worker
```

There is no public sign-up: users log in with **username and password**, and
accounts are created by an operator with `user:create`, which asks for the
password twice without echoing it. `--name "Estudio Pérez"` is optional. The
username accepts letters, numbers, `.`, `-` and `_` (3 to 30 characters) and is
stored in lowercase. Because Better Auth requires a unique email, the account
gets `<username>@users.invalid` until the accountant sets their own.

On first login, the app redirects to `/perfil` (profile) until the accountant
fills in first name, last name and a real email (the rest of the menu stays
disabled). There they can also change their username and photo: the photo is
stored in the database, re-encoded to WebP 256×256 with `sharp`, and served only
to its owner at `/api/avatar/<id>`.

The root `.env` is read by all apps and packages. If port 5433 is taken:
`DB_PORT=5434 pnpm db:up`, then adjust `DATABASE_URL`.

### Several copies at the same time

Everything above is for the main checkout. To run another copy next to it (another branch, another
person, an agent), use a git worktree with its own environment:

```bash
git worktree add ../arquita-<topic> -b <prefix>/<topic> origin/development
cd ../arquita-<topic>
pnpm copy:up                        # ready to run and to test; prints its addresses and its account
pnpm dev
pnpm copy:down                      # when you finish: removes its data
git worktree remove ../arquita-<topic>
```

| Command          | What it does                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm copy:up`   | Installs, generates the Prisma client, creates and migrates the databases of the copy, and prints its addresses. Safe to repeat: same ports, account and data |
| `pnpm copy:down` | Removes its databases, its `.env` and its downloaded files. Stop `pnpm dev` first. With a number, removes a copy whose folder is gone                         |
| `pnpm copy:list` | The copies there are, with their address and folder                                                                                                           |
| `pnpm test:db`   | The database tests of the app and the worker, in the test database of the copy                                                                                |

What each copy has of its own:

|          | Main checkout                 | Copy _n_                                            |
| -------- | ----------------------------- | --------------------------------------------------- |
| App      | `http://localhost:3001`       | `http://copy-<n>.localhost:` 3101, 3111, 3121…      |
| Landing  | `http://localhost:3000`       | `http://copy-<n>.localhost:` 3100, 3110, 3120…      |
| Database | `arquita` on `localhost:5433` | `copy_<n>` and `copy_<n>_test`, on `localhost:5440` |
| `.env`   | yours                         | written by `copy:up`, with generated values         |

- **Use the address it prints,** not `localhost`: the session cookie is shared by all the ports of
  a host, so each copy has its own host name.
- **Its keys are generated,** not yours: a copy starts empty and cannot read claves saved in another
  one. `copy:up` never opens the `.env` of the main checkout. You can add variables to the `.env`
  of the copy: they stay when you repeat it.
- **All the copies share one Postgres** (`docker/compose.copies.yml`), apart from yours. The last
  `copy:down` removes it. If port 5440 is taken: `COPIES_DB_PORT=5441 pnpm copy:up`.
- **`db:migrate`, `db:studio` and `db:cli` work on the database of the copy.** `db:up`, `db:down`
  and `db:admin` are for the Postgres of the main checkout, so a copy refuses them.
- **Its worker is off,** so that two copies never open two sessions in the real ARCA: what you launch
  waits in the queue. To use ARCA from a copy, check that no other worker is running, set
  `ARCA_WORKER=on` in its `.env` and run `pnpm dev` again. Without that variable (main checkout,
  production) the worker always runs.

### Test a client's ARCA login

```bash
pnpm --filter @arquita/worker arca:login-test --client <clientId> [--headless] [--fresh]
```

Reuses the client's saved ARCA session when ARCA still accepts it (no clave sent); otherwise
logs in once with the stored clave fiscal and saves the new session encrypted. A Chromium
window is visible unless you pass `--headless`; `--fresh` ignores the saved session. It prints
the outcome (`Login OK`, `Sesión reutilizada` or an error code such as `CAPTCHA_REQUIRED`) and
the session cookies without their values, and saves `lastLoginOk`/`lastLoginAt`. It never solves
captchas or records traces. Every login counts toward ARCA's controls: see
[`docs/arca-automation-research.md`](docs/arca-automation-research.md).

From the app, the client's page has **Probar clave** (test the clave). It enqueues an internal
`verify-credential` job on the `arca-operation-job` queue, so the worker must be running
(`pnpm dev` starts it). The page refreshes every 3 seconds while the check is queued or running
and shows the outcome; the first gestión run for a client confirms the clave the same way.

### Downloaded files

The worker saves the files of each gestión under `STORAGE_DIR` (default `apps/worker/storage`).
A relative `STORAGE_DIR` (for example `./storage`) is always relative to `apps/worker`; the app
resolves it the same way, and with `STORAGE_DIR` unset it reads `apps/worker/storage`, so
`pnpm dev` works without extra setup. Use an absolute path when the two do not share a checkout. In
production both share the `worker_storage` volume (see [`docs/deploy.md`](docs/deploy.md)).

Files are not kept forever: each operation declares how long it keeps every kind of file (the
row _Files kept_ of its page in [`docs/arca/`](docs/arca/)) and a daily worker task deletes what
is due. Details: _Stored files: retention and cleanup_ in [`docs/deploy.md`](docs/deploy.md).

## Scripts

| Command                       | What it does                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm dev`                    | Starts landing, app and worker in watch mode                                          |
| `pnpm build`                  | Production build of everything (Turborepo)                                            |
| `pnpm typecheck`              | `tsc` (TypeScript 7) in each package                                                  |
| `pnpm test`                   | Vitest in each package                                                                |
| `pnpm lint` / `pnpm lint:fix` | oxlint with type-aware rules                                                          |
| `pnpm fmt` / `pnpm fmt:check` | oxfmt, which also sorts Tailwind classes                                              |
| `pnpm check`                  | fmt:check + lint + typecheck + test                                                   |
| `pnpm test:github`            | Tests of the scripts in `.github/scripts/` and `scripts/`                             |
| `pnpm test:backups`           | End-to-end test of the backup and restore scripts (needs Docker)                      |
| `pnpm test:deploy`            | End-to-end test of the deploy scripts (needs Docker)                                  |
| `pnpm db:*`                   | Database: see [Database](#database)                                                   |
| `pnpm copy:*`, `pnpm test:db` | Another copy: see [Several copies at the same time](#several-copies-at-the-same-time) |

## Database

In development, Postgres 18 runs in Docker (`docker/compose.dev.yml`) and its
data lives in the `arquita-dev_pgdata` volume, so it is not lost when you
stop the containers or reboot your machine.

| Item     | Value                                                 |
| -------- | ----------------------------------------------------- |
| Host     | `localhost:5433` (from pgAdmin: `postgres:5432`)      |
| Database | `arquita`                                             |
| User     | `arquita`                                             |
| Password | `arquita`                                             |
| URL      | `postgresql://arquita:arquita@localhost:5433/arquita` |

### Commands

| Command           | What it does                                                                                                                         | When to use it                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `pnpm db:up`      | Starts only Postgres on `localhost:5433`. Does nothing if it is already running.                                                     | Before `pnpm dev`, or after rebooting your machine.           |
| `pnpm db:admin`   | Starts Postgres and pgAdmin. Prints the pgAdmin URL (`http://localhost:5050`).                                                       | When you want to view or edit data in a web UI.               |
| `pnpm db:cli`     | Opens `pgcli` (SQL console with autocomplete) connected to the database. Exit with `\q` or Ctrl+D.                                   | Quick queries from the terminal.                              |
| `pnpm db:down`    | Stops Postgres and pgAdmin. **Does not delete data**: the database and the pgAdmin configuration stay in their volumes.              | To free memory or ports when you are not working.             |
| `pnpm db:migrate` | Runs `prisma migrate dev`: applies pending migrations and, if you changed `schema.prisma`, creates a new one (it asks for the name). | When cloning the repo, pulling changes or editing the schema. |
| `pnpm db:studio`  | Opens Prisma Studio, a view of the tables based on the Prisma models.                                                                | To browse data using the model names.                         |

Optional variables: `DB_PORT` changes the Postgres port (default `5433`; if you
change it, adjust `DATABASE_URL` in `.env`) and `PGADMIN_PORT` the pgAdmin port
(default `5050`). For example: `PGADMIN_PORT=5051 pnpm db:admin`.

### pgcli

`pnpm db:cli` needs `pgcli` installed once: `sudo pacman -S pgcli` or
`uv tool install pgcli`. Some useful commands inside it:

| Command      | What it does                        |
| ------------ | ----------------------------------- |
| `\dt`        | Lists the tables                    |
| `\d <table>` | Shows a table's columns and indexes |
| `\x`         | Toggles the vertical row view       |
| `\q`         | Quits                               |

### pgAdmin

Run `pnpm db:admin` and open `http://localhost:5050`. It asks for no login and
already has the server **arquita (dev)** registered with its password,
both loaded from `docker/pgadmin/servers.json` and `docker/pgadmin/pgpass`.

The configuration (servers, preferences, saved queries) lives in the
`arquita-dev_pgadmin-data` volume: it survives reboots and
`pnpm db:down`, including servers you add by hand. The files in
`docker/pgadmin/` are imported only the first time; to apply them again:

```bash
pnpm db:down
docker volume rm arquita-dev_pgadmin-data   # also deletes servers added by hand
pnpm db:admin
```

### Common situations

- **After rebooting your machine:** `pnpm db:up` (or `pnpm db:admin` if you want
  pgAdmin). Docker must be running; with rootless Docker enabled by socket, it
  starts on its own when used.
- **You pulled changes with new migrations:** `pnpm db:migrate`.
- **Start with an empty database** (deletes all development data):

  ```bash
  pnpm db:down
  docker volume rm arquita-dev_pgdata
  pnpm db:up && pnpm db:migrate
  ```

  Then create your user again with `user:create`.

- **Production:** backups and restores are a separate matter; see
  [docs/deploy.md](docs/deploy.md).

## Conventions

Agent and contributor rules: [AGENTS.md](AGENTS.md).

- **Add an ARCA operation:** follow the
  [`arca-new-service`](.agents/skills/arca-new-service/SKILL.md) skill. Folders and lists it
  touches: [AGENTS.md](AGENTS.md#branches-and-code).
- **Claves fiscales:** stored only encrypted with `@arquita/crypto`
  (`aad` = client id). Never logged and never sent back to the browser. Losing
  `CREDENTIALS_ENCRYPTION_KEY` makes every clave unreadable: keep it separate
  from the DB backup.
- **Session:** `proxy.ts` only does an optimistic redirect. Every page and
  every server action validates the session with `getAuth().api.getSession(...)`.
- **Styles:** the design system (lavender and violet, light and dark, Source
  Serif 4 / Inter / IBM Plex Mono) is documented in
  [`docs/design-system.md`](docs/design-system.md). Tokens live in
  `packages/ui/src/styles/globals.css` and fonts in each app's `layout.tsx`. New
  components: `pnpm dlx shadcn@latest add <component>` inside `packages/ui`.
- **Branches, issues and PRs:** `development` is the default branch and `main`
  is production. Every change goes through issue + PR, no direct push. See
  [CONTRIBUTING.md](CONTRIBUTING.md).
- **Task board:** ideas and tasks are on the owner's private
  [Trello board](https://trello.com/b/EzGHsaV3/arquita). How agents use it:
  [AGENTS.md](AGENTS.md#task-board).
- **Commits:** Conventional Commits, description in English, imperative mood,
  lowercase, no trailing period, no emojis (e.g.
  `feat(app): add client login form`).
- **Code:** in English. UI copy: Rioplatense Spanish.
