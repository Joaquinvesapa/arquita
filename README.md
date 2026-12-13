# gestion-arca

A system for accountants: each accountant registers their clients with their
ARCA _clave fiscal_ (ARCA tax password) and runs **bulk operations**, meaning
headless automations inside ARCA across many clients at once. The operations are
downloading "Mis Comprobantes", printing the "Constancia de inscripción", exporting the "Datos registrales" report and reading the "CCMA" cuenta corriente (debt) for a period as Excel, ARCA's PDF or both. It includes a public landing page,
on a separate domain, to attract accountants.

> Provisional name. What to build and in what order: [`docs/PRD.md`](docs/PRD.md).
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
docs/        PRD, deploy guide, design system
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
pnpm --filter @gestion-arca/worker exec playwright install chromium   # once
pnpm --filter @gestion-arca/app user:create --username <username>   # your user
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

### Test a client's ARCA login

```bash
pnpm --filter @gestion-arca/worker arca:login-test --client <clientId> [--headless] [--fresh]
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

Files are not kept forever: each operation declares a retention per file kind (constancia PDFs 90
days after their vencimiento, Mis Comprobantes Excel and CSV 6 months after the download, Datos registrales PDFs and CCMA Excel and PDF files 183 days after the download) and a
daily worker task deletes what is due. Details: _Stored files: retention and cleanup_ in
[`docs/deploy.md`](docs/deploy.md).

## Scripts

| Command                       | What it does                                 |
| ----------------------------- | -------------------------------------------- |
| `pnpm dev`                    | Starts landing, app and worker in watch mode |
| `pnpm build`                  | Production build of everything (Turborepo)   |
| `pnpm typecheck`              | `tsc` (TypeScript 7) in each package         |
| `pnpm test`                   | Vitest in each package                       |
| `pnpm lint` / `pnpm lint:fix` | oxlint with type-aware rules                 |
| `pnpm fmt` / `pnpm fmt:check` | oxfmt, which also sorts Tailwind classes     |
| `pnpm check`                  | fmt:check + lint + typecheck + test          |
| `pnpm db:*`                   | Database: see [Database](#database)          |

## Database

In development, Postgres 18 runs in Docker (`docker/compose.dev.yml`) and its
data lives in the `gestion-arca-dev_pgdata` volume, so it is not lost when you
stop the containers or reboot your machine.

| Item     | Value                                                                |
| -------- | -------------------------------------------------------------------- |
| Host     | `localhost:5433` (from pgAdmin: `postgres:5432`)                     |
| Database | `gestion_arca`                                                       |
| User     | `gestion_arca`                                                       |
| Password | `gestion_arca`                                                       |
| URL      | `postgresql://gestion_arca:gestion_arca@localhost:5433/gestion_arca` |

### Comandos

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
already has the server **gestion-arca (dev)** registered with its password,
both loaded from `docker/pgadmin/servers.json` and `docker/pgadmin/pgpass`.

The configuration (servers, preferences, saved queries) lives in the
`gestion-arca-dev_pgadmin-data` volume: it survives reboots and
`pnpm db:down`, including servers you add by hand. The files in
`docker/pgadmin/` are imported only the first time; to apply them again:

```bash
pnpm db:down
docker volume rm gestion-arca-dev_pgadmin-data   # also deletes servers added by hand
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
  docker volume rm gestion-arca-dev_pgdata
  pnpm db:up && pnpm db:migrate
  ```

  Then create your user again with `user:create`.

- **Production:** backups and restores are a separate matter; see
  [docs/deploy.md](docs/deploy.md).

## Conventions

Agent and contributor rules: [AGENTS.md](AGENTS.md).

- **Add an ARCA operation:** create `packages/arca/src/operations/<id>/` with
  `defineOperation({ id, label, description, paramsSchema, run })` and register
  it in `packages/arca/src/registry.ts`. The worker picks it up with no other
  changes.
- **Claves fiscales:** stored only encrypted with `@gestion-arca/crypto`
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
- **Commits:** Conventional Commits, description in English, imperative mood,
  lowercase, no trailing period, no emojis (e.g.
  `feat(app): add client login form`).
- **Code:** in English. UI copy: Rioplatense Spanish.
