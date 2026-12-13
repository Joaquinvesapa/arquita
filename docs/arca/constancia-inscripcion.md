# Constancia de inscripción — ARCA screen map

How the `constancia-inscripcion` operation prints a person's constancia from the Sistema
Registral. Read before changing `packages/arca/src/operations/constancia-inscripcion/`.
Template and rules: `.agents/skills/arca-new-service/`.

| Field         | Value                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Operation id  | `constancia-inscripcion`                                                                                 |
| Portal card   | `a.panel[title="padron-puc-consulta-internet"]` (SISTEMA REGISTRAL)                                      |
| Opens in      | popup `https://seti.afip.gob.ar/padron-puc-consulta-internet/AccessPointAction.do`; content in an iframe |
| Person picker | «Elegí una persona para ingresar», links `ResponsiveIndexInternetAction.do?idPersona=<CUIT>`             |
| Output        | one-page PDF printed like ARCA's «IMPRIMIR PANTALLA», plus vigencia and verificador                      |
| Last verified | 2026-12-04, monotributista and a non-monotributo represented person                                      |

## Flow

| #   | Page                                  | Action                               | Selector / URL                                                                                              |
| --- | ------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | portal `/portal/app/mis-servicios`    | open the card                        | `title="padron-puc-consulta-internet"`                                                                      |
| 2   | `AccessPointAction.do`                | choose the person by CUIT            | `a[href*="ResponsiveIndexInternetAction.do?idPersona="]`                                                    |
| 3   | `ContenidoInternetAction.do` (iframe) | go to the constancia                 | `GET ConstanciaForwardAction.do` → `ConstanciaDispatcherAction.do?cuit=<CUIT>`                              |
| 4   | selector (monotributistas only)       | pick the certificate and submit      | `select[name=tipoCertificado]` (1 Inscripción, 2 Opción Monotributo), `input[type=submit][value=Consultar]` |
| 5   | constancia                            | read vigencia and verificador, print | text «CONSTANCIA DE INSCRIPCION», `a[href*="print()"]`                                                      |

## Variants

- Non-monotributo persons get the constancia directly; monotributistas get the selector first.
- Only persons with the Sistema Registral service appear in the picker.
- Changing person: `ResponsiveIndexInternetAction.do?idPersona=<other>`, then step 3 again.

## Empty and error states

- Person missing from the picker: the service is not delegated for that person.
- No vigencia on the page: the PDF is kept 120 days from the download (see `retention.ts`).

## Never touch

The Sistema Registral menu also has trámites (domicilio, actividades, …): never open them.

## Open questions

None known.
