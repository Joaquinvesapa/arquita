# Datos registrales — ARCA screen map

How the `datos-registrales` operation downloads a person's «Datos registrales» report from the
Sistema Registral: the PDF ARCA generates behind the «EXPORTAR» button, kept as ARCA gives it.
Read before changing `packages/arca/src/operations/datos-registrales/`. Template and rules:
`.agents/skills/arca-new-service/`. The portal card and the person picker are the same as in
[`constancia-inscripcion.md`](constancia-inscripcion.md).

| Field         | Value                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operation id  | `datos-registrales`                                                                                                                                                         |
| Portal card   | `a.panel[title="padron-puc-consulta-internet"]` (SISTEMA REGISTRAL)                                                                                                         |
| Opens in      | popup on `seti.afip.gob.ar/padron-puc-consulta-internet/`; content in `iframe#iconte` (name `contenido`)                                                                    |
| Person picker | «Elegí una persona para ingresar», links `ResponsiveIndexInternetAction.do?idPersona=<CUIT>`                                                                                |
| Output        | `resumen_<CUIT>.pdf` in ARCA, saved as `resumen_<CUIT>_<YYYY-MM-DD>.pdf` (day of the download): ARCA's own report (Apache FOP), A4 landscape, 2–4 pages, CUIT on every page |
| Files kept    | PDF: 183 days after the download                                                                                                                                            |
| Last verified | 2026-12-10, a person with no represented persons, a monotributista and her represented sucesión                                                                             |

## Flow

| #   | Page (origin + path)                                                 | Action                           | Selector / URL                                                                                                                | Wait for                            |
| --- | -------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1   | `portalcf.cloud.afip.gob.ar/portal/app/mis-servicios`                | open the card                    | `a.panel[title="padron-puc-consulta-internet"]`                                                                               | popup `domcontentloaded`            |
| 2   | `seti.afip.gob.ar/padron-puc-consulta-internet/AccessPointAction.do` | choose the person by CUIT        | `a[href*="ResponsiveIndexInternetAction.do?idPersona=<CUIT>"]`                                                                | `iframe#iconte` loaded              |
| 3   | iframe `ContenidoInternetAction.do?idPersona=<CUIT>`                 | open the «Consulta» tab          | `a[href="#2"]`                                                                                                                | tab content visible                 |
| 4   | same                                                                 | «Datos registrales» → «INGRESAR» | `a[onclick="DoPost();"]` (submits `form[name=myForm]`, POST `/listasabana-web/home?cuitDeTrabajo=<CUIT>`, target `contenido`) | iframe on `/listasabana-web/home`   |
| 5   | iframe `seti.afip.gob.ar/listasabana-web/home` (Vaadin 7.7)          | «EXPORTAR»                       | `.v-button:has(.v-button-caption:text-is("EXPORTAR"))`                                                                        | `.v-window iframe[src*="resumen_"]` |
| 6   | Vaadin window                                                        | fetch the PDF                    | GET the window iframe `src`, `/listasabana-web/home/APP/connector/0/<n>/source/resumen_<CUIT>.pdf`                            | `200 application/pdf`               |

Notes:

- Steps 3–5 run inside `iframe#iconte`; Playwright reaches them with
  `page.frameLocator("#iconte")`. The INGRESAR button of step 4 is hidden until the «Consulta»
  tab is open.
- «EXPORTAR» does not fire a browser download and does not open a new page: it opens a Vaadin
  window (`.v-window`) with a `.v-browserframe` iframe that shows the PDF. The connector ids
  (`0/<n>`) change on every load, so read the `src` from the DOM, never build it.
- The PDF answers with `Content-Disposition: filename="resumen_<CUIT>.pdf"` and needs the session
  cookies. The operation fetches it with `fetch(src, { credentials: "include" })` run inside the
  Vaadin frame (same origin, same cookies; Playwright routes do not see `context.request`). A
  `src` on another origin is never fetched: the job fails with «ARCA no generó el reporte de
  datos registrales» (`UNEXPECTED_PAGE`).
- The download is bounded: the page fetch aborts after the operation's `timeoutMs` (30 s by
  default) and the job stops at once when it is cancelled. A hung GET ends in `UNEXPECTED_PAGE`
  «ARCA no generó el reporte de datos registrales»; nothing is saved.
- The bytes must be `200`, `application/pdf` and start with `%PDF-`, or the job fails with the
  same error.
- CUIT rule (`datos-registrales/pdf.ts`), both required or the job fails with `WRONG_PERSON`
  and saves nothing:
  1. the window iframe `src` read from the DOM ends in `resumen_<target CUIT>.pdf`;
  2. when the PDF text streams have readable CUITs (every page header has «CUIT/CUIL <CUIT>»),
     the target is among them; other CUITs may appear. With no readable CUIT, rule 1 decides.

## Variants

- **No represented persons:** the card goes straight to `ResponsiveIndexInternetAction.do`
  (no picker); the header still shows «Representando a» with the person itself.
- **With represented persons:** the picker lists «YO» and «Mis representados». Only persons
  holding the Sistema Registral service appear. Change person by going back to
  `AccessPointAction.do` and choosing another one; the next export holds the new CUIT.
- **Report sections depend on the person.** Always: header (identity), «REFLEJO DE DATOS
  REGISTRADOS», «Observaciones Constancia Inscripción», «Domicilio Fiscal Electrónico»,
  «Domicilios», «E-Mails», «Teléfonos», «Actividades». When registered: «Datos Digitales»,
  «Impuestos», «Categorías», «Actividades Monotributista», «Caracterizaciones», «Jubilación»,
  «Bancarias», «Traslados de dependencia», «Monotributo». Seen lengths: 2 pages (no taxes),
  3 pages (sucesión), 4 pages (monotributista).

## Empty and error states

- Person missing from the picker: the service is not delegated for that person (same as the
  constancia).
- The Vaadin window never opens or its iframe is not a PDF: not observed; treat as a failed job
  with an «ARCA no generó el reporte» error and keep the screenshot out of the logs.

## Never touch

The Sistema Registral home lists many trámites next to the consultas (alta y baja de impuestos,
domicilios, teléfonos, e-mails, actividades, relaciones, «MODIFICAR CORREO», «MODIFICAR
TELÉFONO», «CONTINUAR»): never open them. In «Datos registrales» only «EXPORTAR» is used; the
«Domicilio», «Mas información» and «Documentos» menus were not explored.

## Open questions

- Whether «Datos registrales jurisdiccionales» (`DoPostRut()`) or «Datos aduaneros»
  (`DoPostImpoExpo()`) are wanted later: same `/listasabana-web/home` app, same EXPORTAR likely.
- Whether ARCA throttles repeated exports in one session (three exports in one session were fine).
