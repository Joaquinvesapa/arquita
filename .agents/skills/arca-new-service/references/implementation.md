# Implementing a new ARCA operation

An operation is two folders with the same id, one line in each of four lists, and its own docs.
Nothing else in the code names it. Two operations built at the same time only meet in the lists.

## In ARCA: `packages/arca/src/operations/<id>/`

Canonical example: `packages/arca/src/operations/constancia-inscripcion/`. Copy its shape.

| Piece                                                                               | Where                                                                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Operation (`defineOperation`: id, label, description, paramsSchema, retention, run) | `packages/arca/src/operations/<id>/index.ts`                                             |
| Page parsing kept pure and unit-tested                                              | `packages/arca/src/operations/<id>/parse.ts`                                             |
| Fake ARCA pages for tests (no live ARCA in tests)                                   | `packages/arca/src/operations/<id>/fake-*.ts`                                            |
| Registration                                                                        | `packages/arca/src/registry.ts` (list), and the id in `registry.test.ts`                 |
| Opening the portal card                                                             | `openPortalService` in `packages/arca/src/session/portal.ts`                             |
| Pauses                                                                              | `pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal)` from `packages/arca/src/pacing.ts` |
| Typed failures                                                                      | `ArcaError` codes in `packages/arca/src/errors.ts`                                       |
| File retention per artifact kind                                                    | `retention` (see `packages/arca/src/retention.ts`)                                       |

The app imports it by its path (`@arquita/arca/operations/<id>`): `packages/arca/src/index.ts`
does not need a line.

## In the app: `apps/app/src/gestiones/<id>/`

| File                                    | What it says                                                                                                                         | List in `apps/app/src/gestiones/`   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| `meta.ts`                               | Titles, card, service, state text, deleted-files notice, estimate. Browser-safe: never import `@arquita/arca`                        | `metas.ts`                          |
| `server.ts`                             | Which represented persons it can use, how to read what its launcher sends, how the lists describe a run, how to read a job's results | `servers.ts`                        |
| `setup.tsx`                             | Its launcher: its form, params, summary and confirmation                                                                             | `screens.ts`, through `screens.tsx` |
| `results.tsx`                           | Its detail: figures, filters, files                                                                                                  | `screens.ts`, through `screens.tsx` |
| `pages.db.test.ts`, `launch.db.test.ts` | What the accountant reads, and that it launches like the others                                                                      | none                                |

- `setup.tsx` puts together `LauncherPage`, `LauncherClients` and `LaunchBar`; `results.tsx`,
  `RunPage`, `RunSummary`, `RunFiles`, `RunFilters` and `JobsTable`
  (`apps/app/src/components/gestion-launcher.tsx`, `launcher-clients.tsx`, `gestion-detail.tsx`).
- Copy the closest one: `datos-registrales` takes no params; `ccma` has a form, its own table and
  its own state; `mis-comprobantes` has a period in days.
- Ownership, blocked clients, limits, rows and queue are in `apps/app/src/lib/gestiones.ts` and
  run for every gestión: `server.ts` only answers its questions.
- Two gestiones that share an ARCA service share a piece (`sistema-registral*.ts`), never an `if`
  by id.
- In its page and launch tests, `gestionPages({ services: ["<service>"] })` gives its service to a
  represented person.
- The database tests are skipped without `CLIENTS_DB_TEST=1` and `DATABASE_URL` (a scratch
  database, never the dev one).

## Docs

- `docs/arca/<id>.md`: the screen map, with how long its files are kept.
- `odd/tasks/<id>.md`: the requirement, the acceptance criteria and the log.

## Rules

- Act on `context.target.cuit`; select the person by CUIT, never by position, and check the
  page shows that CUIT before reading or downloading.
- Every artifact kind `run` saves is declared in `retention`; the worker refuses others.
- Never log the clave, cookies or full URLs with query strings.
- Tests drive the fake pages through the operation's public `run`; one RED test per rule.
