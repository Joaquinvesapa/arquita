# Administrador de Relaciones: ARCA screen map

How the internal `sync-relations` operation reads the persons a client represents in ARCA and the
services the client holds on each. Read before changing
`packages/arca/src/operations/sync-relations/`.

> **Written from the code on 2026-12-28, not from a reconnaissance in ARCA.** It says what the
> operation does and expects. What ARCA shows today was not checked for this page. The original
> reconnaissance (2026-12-03) is summarized in
> [`odd/tasks/mis-comprobantes.md`](../../odd/tasks/mis-comprobantes.md) (S3).

| Field         | Value                                                                          |
| ------------- | ------------------------------------------------------------------------------ |
| Operation id  | `sync-relations` (internal: never offered as a gestión)                        |
| Portal card   | `a.panel[role="button"][title="adminrel"]` via `openPortalService`             |
| Opens in      | popup                                                                          |
| Person picker | `#tblAutoridadAplicacion_cmbCont`: always the CUIT that logs in                |
| Output        | no files; the represented persons and their services, in `clientsRepresentees` |
| Files kept    | none                                                                           |
| Last verified | not verified for this page                                                     |

## When it runs

The accountant presses «Actualizar relaciones» on the client's page. The app starts it only if the
client has the relations check on and a clave that ARCA did not reject. While one read is queued or
running, another request starts nothing (`apps/app/src/lib/relations-sync.ts`).

## Flow

| #   | Page                             | Action                               | Selector / URL                                         | Wait for                        |
| --- | -------------------------------- | ------------------------------------ | ------------------------------------------------------ | ------------------------------- |
| 1   | Mis servicios                    | open the card                        | `title="adminrel"`                                     | popup                           |
| 2   | contributor selection, if shown  | choose the CUIT that logs in         | `#tblAutoridadAplicacion_cmbCont`                      | URL with `main.aspx`            |
| 3   | `main.aspx`                      | consult the user                     | `a[href="tx.CLA.verDatosUsuario.aspx"]`                | URL with `verDatosUsuario.aspx` |
| 4   | `tx.CLA.verDatosUsuario.aspx`    | show the represented persons         | `#cmbMostrarRepresentados`                             | first link to a detail          |
| 5   | same                             | collect one link per person, by CUIT | `a[href*="tx.CLA.verDetalleRelacion.aspx"]`, param `r` |                                 |
| 6   | `tx.CLA.verDetalleRelacion.aspx` | read the table, once per person      | columns «Representante», «Servicio», «Aceptada»        | `domcontentloaded`              |

- **Pace:** 1.5 to 4 seconds between pages, like every operation.
- **Which services count:** rows whose «Representante» is the CUIT that logs in and whose «Aceptada»
  is `SI`. The service name is stored exactly as ARCA writes it.
- **Names:** the detail page has no name. It comes from the options of step 2 or, for the client's
  own person, from «Usuario Representado» in step 4. A person without a name is stored with `null`.
- **Logs:** step names and counts only, never names or CUITs.

## What is stored

`apps/worker/src/relations.ts` writes everything in one transaction with the job's success:

- one row per person (`clientId` + `cuit`) with its services; a name ARCA did not give this time
  does not erase the stored one;
- persons ARCA no longer lists are deleted;
- `relationsSyncedAt` is updated and `relationsSyncError` cleared.

If the job fails for good, only `relationsSyncError` changes: the last good read stays.

## Variants

ARCA can skip the contributor selection and land on `main.aspx`. The operation then continues at
step 3.

## Empty and error states

| What happens                                                     | Result                |
| ---------------------------------------------------------------- | --------------------- |
| The client does not have the service in Mis servicios            | `SERVICE_NOT_ENABLED` |
| The selection does not offer the CUIT that logs in               | `UNEXPECTED_PAGE`     |
| No link to a detail appears after step 4                         | `UNEXPECTED_PAGE`     |
| A detail link or a detail table has an unknown shape             | `UNEXPECTED_PAGE`     |
| ARCA answers 5xx or does not answer when a detail page is opened | `ARCA_UNAVAILABLE`    |

## Never touch

«Revocar», «Nueva Relación» and «Adherir Servicio»: they change the client's relations in ARCA.

## Open questions

- What ARCA shows for a client that represents nobody. The operation expects at least one detail
  link, so an empty list ends in `UNEXPECTED_PAGE`.
- Whether the selectors above still match the live site.
