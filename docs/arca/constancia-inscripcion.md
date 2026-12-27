# Constancia de inscripción — ARCA screen map

How the `constancia-inscripcion` operation prints a person's constancia from the Sistema
Registral. Read before changing `packages/arca/src/operations/constancia-inscripcion/`.
Template and rules: `.agents/skills/arca-new-service/`.

| Field         | Value                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| Operation id  | `constancia-inscripcion`                                                                                   |
| Portal card   | `a.panel[title="padron-puc-consulta-internet"]` (SISTEMA REGISTRAL)                                        |
| Opens in      | popup `https://seti.afip.gob.ar/padron-puc-consulta-internet/AccessPointAction.do`; content in an iframe   |
| Person picker | «Elegí una persona para ingresar», links `ResponsiveIndexInternetAction.do?idPersona=<CUIT>`               |
| Output        | one-page PDF printed like ARCA's «IMPRIMIR PANTALLA», plus vigencia and verificador                        |
| Files kept    | PDFs (both kinds): 90 days after the vencimiento; 120 days after the download when ARCA showed no vigencia |
| Last verified | 2026-12-14, a monotributista that only gets the Opción (2026-12-04: the other two variants)                |

## Flow

| #   | Page                                  | Action                               | Selector / URL                                                                                              |
| --- | ------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | portal `/portal/app/mis-servicios`    | open the card                        | `title="padron-puc-consulta-internet"`                                                                      |
| 2   | `AccessPointAction.do`                | choose the person by CUIT            | `a[href*="ResponsiveIndexInternetAction.do?idPersona="]`                                                    |
| 3   | `ContenidoInternetAction.do` (iframe) | go to the constancia                 | `GET ConstanciaForwardAction.do` → `ConstanciaDispatcherAction.do?cuit=<CUIT>`                              |
| 4   | selector (some monotributistas)       | pick the certificate and submit      | `select[name=tipoCertificado]` (1 Inscripción, 2 Opción Monotributo), `input[type=submit][value=Consultar]` |
| 5   | constancia                            | read vigencia and verificador, print | text «CONSTANCIA DE INSCRIPCION» or «CONSTANCIA DE OPCIÓN», `a[href*="print()"]`                            |

## Variants

ARCA shows one of three pages at step 3; the operation tells them apart and never guesses.

| Person                        | Page at step 3                                                                                                                                      | Operation prints         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Not a monotributista          | «CONSTANCIA DE INSCRIPCION» directly                                                                                                                | Inscripción              |
| Monotributista, with selector | the tipo selector                                                                                                                                   | Inscripción, then Opción |
| Monotributista, Opción only   | «CONSTANCIA DE OPCIÓN» / «Régimen Simplificado para Pequeños Contribuyentes» directly, title «Formulario de Impresión de Constancia de Monotributo» | Opción only              |

- Opción only: the Sistema Registral menu has no other constancia entry, so ARCA offers this
  person no Inscripción. A GET to `ConstanciaDispatcherAction.do?cuit=<CUIT>&tipoCertificado=1`
  does return one («No registra impuestos activos»), but it is not reachable from the UI: the
  operation does not use it. The Opción page has the same layout, vigencia, hora, verificador
  and «IMPRIMIR PANTALLA» as the Inscripción one.
- Only persons with the Sistema Registral service appear in the picker.
- Changing person: `ResponsiveIndexInternetAction.do?idPersona=<other>`, then step 3 again.

## Empty and error states

- Person missing from the picker: the service is not delegated for that person.
- No vigencia on the page: the PDF is kept 120 days from the download (see `retention.ts`).

## Never touch

The Sistema Registral menu also has trámites (domicilio, actividades, …): never open them.

## Open questions

None known.
