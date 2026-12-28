# Feature: Rename project and application to Arquita

Issue: #140 · Repo: `Joaquinvesapa/arquita` · Stack: `feat/rename-arquita-01` → `02` → `03`

## Specs

- **S1**: Rename GitHub repository from `Joaquinvesapa/gestion-arca` to `Joaquinvesapa/arquita`, update local `origin`, and align `gh stack` to the new repository.
- **S2**: Rebrand visible UI wordmark and monogram to `"Arquita"` + `"A"` across landing, sidebar, mobile top bar, and login form, and update HTML page `<title>` metadata (`"Arquita — Automatizá ARCA para todos tus clientes"` on landing, `"Arquita"` on app) and profile copy (`"Arquita"`).
- **S3**: Migrate browser `localStorage` pinned-services key from `"gestion-arca:pinned-services:"` to `"arquita:pinned-services:"` with a one-time fallback read from the legacy key so existing users do not lose pinned services; cover with unit tests.
- **S4**: Update live design system documents (`design/system.md`, `design/system.html`, `docs/design-system.md`) to `"Arquita"` + `"A"`, leaving historical `design/<feature>/` artboards and closed `odd/tasks/*.md` logs untouched.
- **S5**: Rename the monorepo package scope from `@gestion-arca/*` to `@arquita/*` across root and workspace `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `tsconfig.json`, `components.json`, `globals.css`, source/test imports, internal non-persisted identifiers (`arquitaPrisma`, `data-arquita-stale`, `__arquitaPrintRequested`), Dockerfiles (`turbo prune` / `pnpm --filter`), `.github/workflows/ci.yml`, `.github/scripts/*.test.mjs`, and `.agents/skills/arca-new-service/assets/arca-recon.ts`.
- **S6**: Rename dev and prod Docker Compose project names (`arquita-dev`, `arquita`), Postgres default user/db (`arquita`), `env.example`, `docker/prod.env.example`, `package.json` `db:cli`, `docker/pgadmin/*`, backup/restore scripts (`arquita-*.sql.gz`, keeping retention cleanup for legacy `gestion_arca-*.sql.gz`), and live repository docs (`README.md`, `AGENTS.md`, `docs/PRD.md`, `docs/deploy.md`, `docs/infra-roadmap.md`, `.agents/skills/arca-new-service/SKILL.md`).
- **S7**: Submit the 3-layer stack via `gh stack`, verify CI and `pr-policy` green on every layer, merge to `development`, update local dev DB, release `v0.3.0` (`development` → `main`), and perform the clean VPS migration to `/opt/arquita` with `--no-owner --no-acl` dump/restore and volume copy (`worker_storage`, `caddy_data`).

## Tasks

- [x] **T1** (S1): Rename GitHub repo to `Joaquinvesapa/arquita`, update remote/gh-stack, open `#140` — inline — commit: N/A (repo metadata)
- [x] **T2** (S2, S3, S4): PR 1 — Rebrand visible UI, metadata, `localStorage` fallback + tests, and live design system — inline — branch: `feat/rename-arquita-01` (`a74163a`)
- [x] **T3** (S5): PR 2 — Rename monorepo scope `@gestion-arca/*` → `@arquita/*`, Dockerfiles, and CI — inline — branch: `feat/rename-arquita-02` (`23f6248`)
- [x] **T4** (S6): PR 3 — Rename Docker/DB defaults, backup scripts, and live docs + independent verification (`gentle-ai-verify`, Risk: items 1, 5) — inline + verify — branch: `feat/rename-arquita-03`
- [x] **T5** (S7): Submit stack, confirm `pr-policy` + `ci` green on all 3 PRs, merge stack to `development`, update local dev DB — inline — merged: #141, #142, #143 (the local dev DB step is not recorded)
- [x] **T6** (S7): Release `v0.3.0` (`development` → `main`) and execute clean VPS migration to `/opt/arquita` — inline + user coordination — evidence: issue #145

## Log

- **L1** (user): "Buen dia papu, hoy es un nuevo dia y toca ponernos con cositas. Quiero que hagamos algo que dejamos pendiente desde que arrancamos el proyecto y que yo deje como pendiente porque no sabia como resolverlo: el nombre. Ya decidimos un nombre "arquita" o "Arquita", y ahora lo que tenemos que hacer es que tenemos que cambiarle el nombre a la app y tambien al repositorio para dejarlo bien armadito, te parece? Primero quiero que hagas un gran analisis de impacto para ver en todos los lados que tenemos que hacer cambios sobre esto y luego armamos un plan de implementación"
- **L2** (user decisions): "1. Quiero que vayamos con Arquita + A por ahora luego haremos un logo mejor / 2. Si / 3. A / 4. Si"
- **L3** (user approval): "Si, me cierra, vamos con todo nomas, fase por fase"
- **L4** (evidence): Renamed GitHub repo to `Joaquinvesapa/arquita`, updated `origin`, reset `.git/gh-stack`, opened issue `#140`, initialized stack `feat/rename-arquita-01`.
