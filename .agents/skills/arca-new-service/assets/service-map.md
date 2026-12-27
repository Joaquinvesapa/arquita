# <Service label> — ARCA screen map

What this service does in ARCA, what we take from it, and for which persons. Read before
changing `packages/arca/src/operations/<id>/`. No real CUITs, names or data here: the repo is
public. Use placeholders like `<CUIT>`.

| Field         | Value                                                        |
| ------------- | ------------------------------------------------------------ |
| Operation id  | `<id>`                                                       |
| Portal card   | `a.panel[title="<card title>"]` in Mis servicios             |
| Opens in      | popup / same tab / iframe `<src>`                            |
| Person picker | how the represented person is chosen (always by CUIT)        |
| Output        | files (kind, format) and data we store                       |
| Files kept    | per kind of file: days, and from when (`retention`)          |
| Last verified | YYYY-MM-DD, client type used (e.g. monotributista with reps) |

## Flow

| #   | Page (origin + path) | Action        | Selector             | Wait for                 |
| --- | -------------------- | ------------- | -------------------- | ------------------------ |
| 1   | `https://...`        | open the card | `a.panel[title=...]` | popup `domcontentloaded` |

## Variants

How the flow changes by client type (monotributista, responsable inscripto, "No aplica",
represented persons, services not enabled).

## Empty and error states

Texts and selectors for "no results", "service not enabled", session expired, ARCA down.

## Never touch

Buttons and links seen on these pages that write in ARCA (e.g. «Revocar», «Presentar»).

## Open questions

What the reconnaissance could not confirm.
