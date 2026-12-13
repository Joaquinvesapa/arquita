# agents-md

Add a root `AGENTS.md` (project overview, stack, goal, and working rules) and move every human/agent-facing doc to English.
Worked in the isolated worktree `../gestion-arca-agents-md` on branch `docs/agents-md` (from `origin/development`) so the agent on `feat/arca-login` is not disturbed.

## Specs

- S1 AGENTS.md: "Quiero que creemos un AGENTS.md en el que vamos a explicar de que trata el proyecto, qué tecnologias usamos, cuál es el objetivo del proyecto y tambien algunas reglas que quiero que tengamos en cuenta a la hora de tener nomenclaturas, como escribir documentacion, como escribir commits"
- S2 Docs in English: "Quiero que las documentaciones que sirvan para explicar como funciona el sistema, como se tiene que trabajar, info de qué hace el sistema y manuales de usuario siempre lo tengamos en Ingles como idioma pincipal."
  - Decision (L2): translate ALL existing docs in this PR ("Traducir todo en este PR").
  - Scope: `README.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/*`, `docs/*.md`, `design/system.md`. Out of scope: UI copy (stays Rioplatense Spanish), code strings, `odd/tasks/*` logs (they quote the user verbatim).
- S3 Commits: "Quiero que siempre usemos convetional commits sin emojis, formato comun, simple, neutro"
  - Decision (L2): description in English ("Inglés").
- S4 DB tables: "Quiero que siempre las tablas en la db se escriban en plural y en ingles como 'clients' 'users' 'clientsLogins', etc."
  - Decision (L2): camelCase plural; rename existing tables later in a separate issue after `feat/arca-login` merges ("camelCase plural, renombrar luego").
- S5 UI design: "Quiero que siempre que tengamos que diseñar algo en la UI respetemos el design system y las skills de taste para llevar un orden y antes de confirmar proponer hacer un design para verlo representado"
  - Decision (L2): copy `design-taste-frontend` into the repo at `.agents/skills/` ("Copiarla al repo").
- S6 Workflow changes: "Siempre que se quiera hacer un cambio del workflow respecto a los PR, issues, github workflows, etc, tenemos que tambien dejarlo notado en el AGENTS.md para que el agente lo pueda seguir"
- S7 Doc style: "Las documentaciones tienen que ser un hibrido entre texto que sea legible para un humano pero tambien que le facilite al agente trabajar y entender cómo tiene que trabajar."
- S8 Isolation: "fijate que estamos en una rama que otro agente esta tocando haciendo una feature, entonces decime como es la mejor manera de trabajarlo para no pinchar el otro agente, no molestarlo y eso"

### Translation glossary (T2-T4 use the same terms)

| Spanish                                                             | English                                                                 |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| contador / estudio contable                                         | accountant / accounting firm                                            |
| cliente (contribuyente)                                             | client (taxpayer)                                                       |
| gestión / gestión masiva                                            | bulk operation (`OperationRun`); per-client job (`OperationJob`)        |
| operación de ARCA                                                   | ARCA operation                                                          |
| clave fiscal                                                        | clave fiscal (ARCA tax password) — keep the term, gloss it once per doc |
| Mis Comprobantes, ARCA, CUIT, Monotributista, Responsable Inscripto | keep as is                                                              |
| condición frente al IVA                                             | VAT status                                                              |
| landing                                                             | landing page                                                            |
| recibo (del CI)                                                     | receipt                                                                 |
| corrida                                                             | run                                                                     |

## Tasks

| ID                                                                                                                                         | Specs      | Route  | Commit  |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------ | ------- |
| T1 Write `AGENTS.md`, reference `design-taste-frontend` (installed globally, see L4)                                                       | S1, S3-S7  | inline | 94b672a |
| T2 Translate `README.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/*`; switch commit rule to English | S2, S3, S7 | worker | 15e0e63 |
| T3 Translate `docs/PRD.md`, `docs/deploy.md`, `docs/infra-roadmap.md`                                                                      | S2, S7     | worker | 70539d2 |
| T4 Translate `docs/design-system.md`, `design/system.md`                                                                                   | S2, S7     | worker | e89cf62 |
| T5 Check fmt and links, commit work units, list follow-ups                                                                                 | S2, S8     | inline | 67e30de |

## Log

- L1 (user, 2026-12-03): "Quiero que creemos un AGENTS.md en el que vamos a explicar de que trata el proyecto, qué tecnologias usamos, cuál es el objetivo del proyecto y tambien algunas reglas que quiero que tengamos en cuenta a la hora de tener nomenclaturas, como escribir documentacion, como escribir commits
  - Quiero que las documentaciones que sirvan para explicar como funciona el sistema, como se tiene que trabajar, info de qué hace el sistema y manuales de usuario siempre lo tengamos en Ingles como idioma pincipal.
  - Quiero que siempre usemos convetional commits sin emojis, formato comun, simple, neutro
  - Quiero que siempre las tablas en la db se escriban en plural y en ingles como 'clients' 'users' 'clientsLogins', etc.
  - Quiero que siempre que tengamos que diseñar algo en la UI respetemos el design system y las skills de taste para llevar un orden y antes de confirmar proponer hacer un design para verlo representado
  - Siempre que se quiera hacer un cambio del workflow respecto a los PR, issues, github workflows, etc, tenemos que tambien dejarlo notado en el AGENTS.md para que el agente lo pueda seguir
  - Las documentaciones tienen que ser un hibrido entre texto que sea legible para un humano pero tambien que le facilite al agente trabajar y entender cómo tiene que trabajar.
    Quiero que vayamos con eso, solo que fijate que estamos en una rama que otro agente esta tocando haciendo una feature, entonces decime como es la mejor manera de trabajarlo para no pinchar el otro agente, no molestarlo y eso"
- L2 (user answers, 2026-12-03): commits "Inglés (Recomendado)"; existing docs "Traducir todo en este PR"; tables "camelCase plural, renombrar luego"; taste skill "Copiarla al repo (Recomendado)".
- L3 (evidence): existing tables are singular snake_case via `@@map` (`user`, `client`, `arca_credential`, `operation_run`, ...). `feat/arca-login` has uncommitted `schema.prisma` changes and its own README edits, so the rename waits and README conflicts are expected when that branch updates from `development`.
- L4 (user, 2026-12-03): the skill weighs ~40 MB (1631 files), so it is installed globally instead: "Global + referencia en AGENTS.md (Recomendado)". It lives in `~/work/vesapa-dots/agents/skills/design-taste-frontend`, linked to `~/.agents/skills/`.
- L5 (evidence): `oxfmt --check .` passes; relative links and anchors in the translated docs resolve; `design/system.md` token values unchanged. PRD requirement IDs renamed RF/RNF -> FR/NFR (no other references on `development`). Slice: 4 commits, ~1770 changed lines, all mechanical translation except `AGENTS.md`; one PR is fine to review commit by commit.
- L6 (follow-ups): issue for this PR (pr-policy needs `Closes #N`); issue to rename legacy tables to plural camelCase after `feat/arca-login` merges; Spanish strings in `.github/scripts/*.mjs` and `ci.yml` messages (code, out of scope); `docs/investigacion-automatizacion-arca.md` and README edits on `feat/arca-login` are still Spanish and will conflict with the translated README when that branch updates.
