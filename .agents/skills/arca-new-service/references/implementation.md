# Implementing a new ARCA operation

Canonical example: `packages/arca/src/operations/constancia-inscripcion/`. Copy its shape.

| Piece                                                                               | Where                                                                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Operation (`defineOperation`: id, label, description, paramsSchema, retention, run) | `packages/arca/src/operations/<id>/index.ts`                                             |
| Page parsing kept pure and unit-tested                                              | `packages/arca/src/operations/<id>/parse.ts`                                             |
| Fake ARCA pages for tests (no live ARCA in tests)                                   | `packages/arca/src/operations/<id>/fake-*.ts`                                            |
| Registration                                                                        | `packages/arca/src/registry.ts` and `packages/arca/src/index.ts`                         |
| Opening the portal card                                                             | `openPortalService` in `packages/arca/src/session/portal.ts`                             |
| Pauses                                                                              | `pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal)` from `packages/arca/src/pacing.ts` |
| Typed failures                                                                      | `ArcaError` codes in `packages/arca/src/errors.ts`                                       |
| File retention per artifact kind                                                    | `retention` (see `packages/arca/src/retention.ts`)                                       |
| Catalog card and launcher                                                           | `apps/app/src/lib/services-catalog.ts`, `apps/app/src/components/gestion-launcher.tsx`   |
| Results and files in the app                                                        | `apps/app/src/lib/gestiones.ts`, `apps/app/src/lib/artifacts.ts`                         |

Rules:

- Act on `context.target.cuit`; select the person by CUIT, never by position, and check the
  page shows that CUIT before reading or downloading.
- Every artifact kind `run` saves is declared in `retention`; the worker refuses others.
- Never log the clave, cookies or full URLs with query strings.
- Tests drive the fake pages through the operation's public `run`; one RED test per rule.
