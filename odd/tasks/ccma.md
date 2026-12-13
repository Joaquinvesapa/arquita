# ccma

New gestión: read ARCA's "CCMA - Cuenta corriente de monotributistas y autónomos" debt report for a chosen
period and deliver it as a formatted Excel, ARCA's printed page as PDF, or both.
Worktree `../gestion-arca-ccma`, branch `feat/ccma`. Recon memory: `arca/ccma-recon`.

## Specs

- S1 Service. User: "vamos a agregar la generación de un excel del reporte que permite generar el 'CCMA cuenta
  corriente para monotributistas y autonomos'. Lo que quiero que hagamos es que tenemos que tomar los datos que
  tenemos del reporte que nos genera el CCMA para un periodo determinado que tenemos que poder setear nosotros y
  vamos a armar un excel con un formato especifico y tambien tenemos que dar la opcion de poder exportar el PDF que
  podemos generar utilizando la impresion de la pagina misma del CCMA."
  - Flow (recon): CCMA popup → `seleccionaCuit.asp` (pick the target CUIT) → `P02_ctacte.asp` «RECÁLCULO DE DEUDA A
    FECHA» → «CALCULO DE DEUDA» → `P04_ctacte.asp` «ÚLTIMA DEUDA CALCULADA». Read-only: never «VOLANTE DE PAGO».
- S2 Period. User: "1. Podamos setear un periodo para consultar del CCMA". Período desde / hasta in MM/AAAA, at most
  48 months (user decision: ARCA shows at most 48 períodos per page, so the PDF is one ARCA print and matches the
  Excel). Fecha de cálculo = the run date.
- S3 Outputs. User: "2. Podamos elegir entre imprimir el PDF de la pagina o descargar el excel o ambas." The PDF is
  ARCA's «ÚLTIMA DEUDA CALCULADA» page printed (its «IMPRIMIR» runs `window.print()` on the same page) with all
  períodos shown.
- S4 Excel layout. Requirement (meeting notes): "Judith Vesco solicitó que los reportes exportados a Excel desde el
  CCMA se organicen separando las columnas de debe y haber en función de los subconceptos, distinguiendo el capital
  (subconcepto 19) de los intereses (subconcepto 51) (00:20:48). Joaquin Vesco Aparicio acordó estructurar las filas
  de manera que se unifiquen los datos y faciliten la suma individual de capital o intereses mediante filtros
  (00:21:47)". User: "en lugar de tener varias filas para los deberes y haberes de un mismo concep, en realidad
  organicemos un a misma 'deuda' o mes en una sola linea y en la misma tenemos que tener la información del
  deber/haber para cada concepto."
  - One sheet. One row per (período, impuesto) in ARCA's order (user decision "Período + impuesto").
  - Columns: Período | Impuesto | Concepto | a Debe/Haber pair per subconcepto present, sorted by code: "Capital 019",
    "Intereses 051", any other code as its own pair "Subcpto <code>" (user decision "Columnas propias") | Saldo
    (ARCA's saldo row as is, negative = deudor; never recomputed: 2 of 125 groups do not equal haber − debe).
  - Movements of the same subconcepto and side in one group are summed into one cell.
  - No second "Movimientos" sheet (user decision "No, solo el resumen").
  - Row 1 totals with `SUBTOTAL(9, …)` (sum of the filtered rows); row 2 title (CUIT, períodos, fecha de cálculo);
    row 3 headers with autofilter; data from row 4; panes frozen at D4.
- S5 Format. User: "3. Tenemos que ponerle formato de numeros solamente como tiene el excel que armamos para los
  comprobantes, el tema de los decimales y la separacion de miles mas que nada". Amounts `#,##0.00`. User: "lo haria
  con otras fuentes y si podemos con colores como los que tenemos en la app. Tambien hay que tener en cuenta el tamaño
  de los textos para que no se salgan de las celdas y no se encimen". User: "las fuentes que usemos tenemos que poder
  usarlas cuando deployemos la app".
  - Approved sample (v2): Inter text, Source Serif 4 title, IBM Plex Mono amounts (all SIL OFL), 10 pt; header fill
    `#5652D9` text `#FDFBFF`; totals row `#F0EAFB`; rows banded per período `#F8F5FF`/`#FDFBFF`, grid `#E2D9F2`,
    gridlines hidden; Saldo bold, `#B3261E` if negative, `#357A54` if positive; title merged across the table;
    two-line headers ("Capital 019" / "Debe"); widths from the widest formatted value incl. totals; landscape
    fit-to-width, header row repeated on print.
- S6 Process. Map in `docs/arca/ccma.md` (no real CUITs, names or amounts); design under `design/ccma/` approved by the
  user before any UI; implementation per `.agents/skills/arca-new-service/references/implementation.md`.

- S7 Launcher and detail. User: "Me gusta la 1, vamos a ir con esa." Launcher = `design/ccma/01-configuracion-arriba.html`
  (period, outputs and fecha de cálculo note in one card above the clients table); gestión detail =
  `design/ccma/04-gestion-ccma.html`. 02 and 03 are discarded alternatives. Copy, validation messages, quick period
  choices, file names (`CCMA_<cuit>_<AAAA-MM>_<AAAA-MM>.xlsx|.pdf`) and states come from those artboards.
  - Contract for T3/T4: operation id `ccma`; params `{ periodFrom: "YYYY-MM", periodTo: "YYYY-MM", outputs:
    ("xlsx" | "pdf")[] }` (non-empty, unique) validated by a strict zod schema plus a pure validator exported for the
    app (same pattern as `validateMisComprobantesPeriod`), messages taken verbatim from artboard 01; artifact kinds
    `ccma-xlsx` and `ccma-pdf`; a person without CCMA fails with an `ArcaError` the app shows as «Sin CCMA».

## Tasks

- T1 [S1-S3] Screen map `docs/arca/ccma.md` — worker — commit: 51efeff
- T2 [S2, S3, S6, S7] Launcher design `design/ccma/` — worker (gentle-design) → approved 01 + 04 — commit: this design commit
- T3 [S1-S5, S7] ARCA operation `packages/arca/src/operations/ccma/` (params, navigation, parse, xlsx, pdf, fake pages,
  tests) — after T2 — commit: dde0a27 (worker + parent: registry test, centered text columns)
- T4 [S2, S3, S7] App: catalog, launcher, gestión detail, artifacts, docs — worker + parent docs — commit: this app commit
- T5 [S1-S5] Live run on one client with the user's ok; update the map — fix 4d7b9bc, passed

## Log

- L1 User (original request, verbatim): "Bueno vamos a encarar el armado de un nuevo servicio en el que vamos a
  agregar la generación de un excel del reporte que permite generar el 'CCMA cuenta corriente para monotributistas y
  autonomos'. Lo que quiero que hagamos es que tenemos que tomar los datos que tenemos del reporte que nos genera el
  CCMA para un periodo determinado que tenemos que poder setear nosotros y vamos a armar un excel con un formato
  especifico y tambien tenemos que dar la opcion de poder exportar el PDF que podemos generar utilizando la impresion
  de la pagina misma del CCMA. la idea seria armar un excel que nos permita agergar las deudas y los pagos de manera
  que en lugar de tener varias filas para los deberes y haberes de un mismo concep, en realidad organicemos un a misma
  'deuda' o mes en una sola linea y en la misma tenemos que tener la información del deber/haber para cada concepto.
  Te paso las notas que tomo gemini sobre la reunion en la que tome los requerimientos que indica como se tiene que
  armar el excel: \"Judith Vesco solicitó que los reportes exportados a Excel desde el CCMA se organicen separando
  las columnas de debe y haber en función de los subconceptos, distinguiendo el capital (subconcepto 19) de los
  intereses (subconcepto 51) (00:20:48). Joaquin Vesco Aparicio acordó estructurar las filas de manera que se
  unifiquen los datos y faciliten la suma individual de capital o intereses mediante filtros (00:21:47)\". De igual
  manera quiero que: 1. Podamos setear un periodo para consultar del CCMA 2. Podamos elegir entre imprimir el PDF de
  la pagina o descargar el excel o ambas. 3. Tenemos que ponerle formato de numeros solamente como tiene el excel que
  armamos para los comprobantes, el tema de los decimales y la separacion de miles mas que nada. Vamos a hacer una
  investigación exaustiva y testeo con el CUIT de Murias que tiene varios datos para tomar y vamos a armar bien el
  excel antes de diseñar la pantalla. Quiero que me muestres o me ejemplifiques como quedaria armado el excel"
- L2 Evidence: live read-only recon on 2026-12-12 with a monotributista | autónomo client (memory `arca/ccma-recon`).
  01/2023–12/2026 → 48 períodos on one page (rango 48); 01/2018–12/2026 → 3 pages; 01/2005–12/2005 → totals 0.00 and
  no rows. Codes: impuesto 020, 021, AUT; concepto 019; subconcepto 019, 051, 052, 078. No print CSS.
- L3 User decisions: "Período + impuesto", "Columnas propias" for 052/078, "No, solo el resumen", "Tope de 48 meses".
- L4 User: "Bien me parece bien solamente que lo haria con otras fuentes y si podemos con colores como los que tenemos
  en la app. Tambien hay que tener en cuenta el tamaño de los textos para que no se salgan de las celdas y no se
  encimen" → sample v2 (S5).
- L5 User: "Bien bueno vamos a seguir asi y quiero que tengas en cuenta que las fuentes que usemos tenemos que poder
  usarlas cuando deployemos la app digamos". Fonts are SIL OFL; the worker only writes font names into the xlsx; the
  PDF uses ARCA's Arial/Verdana, covered by Liberation from `playwright install --with-deps` in
  `docker/worker.Dockerfile`.
- L6 Design (T2): `design/ccma/` artboards 01 «Configuración arriba», 02 «Pasos numerados», 03 «Panel lateral»
  (launcher directions) and 04 «Gestión CCMA» (finished gestión with files per person, Completado / Fallido / Sin
  CCMA). Rendered with Playwright, no page errors. Waiting for the user's choice. The canvas cannot show it from this
  session (it reads the main checkout's `design/`); the artboards were opened in the browser instead.
- L7 User: "Me gusta la 1, vamos a ir con esa." → S7 (launcher 01, detail 04). Retention (183 days, copied from the
  other gestiones) and the «Sin CCMA» wording stay as drawn unless the user changes them.
- L8 T3 done in dde0a27: `pnpm check` exit 0 (arca 192 → 193 tests with the alignment test; app 329, worker 49,
  crypto 9). Excel built by `buildCcmaXlsx` from the recon rows matches the approved v2 sample. Open: `CCMA_SERVICE_ID =
  "ccam"` is a guess to confirm in T5; the fake follows the map, not live HTML. Slice boundary: map 51efeff, design
  872cdb5, operation dde0a27.
- L9 T4: `pnpm check` exit 0 (app 347 passed / 102 DB skipped, arca 193, worker 49, crypto 9), app build exit 0, app DB
  tests 449/449. Deviations from artboard 04 kept on purpose (shared gestión layout): ZIP in the shared area, run badge
  reads «Terminó con fallas» when a job is «Sin CCMA», h1 «CCMA» with the date in the breadcrumb. Selecting a client
  picks its own person (shared helper). Represented persons qualify when ARCA lists a service named «CCMA…»: confirm
  the exact name in T5 together with `CCMA_SERVICE_ID`. AGENTS.md and docs/deploy.md updated by the parent.
- L10 User (live run): "Hubo un fallo y es que con murias no encontro deuda pero si hubo deudas cuando investigamos.
  Revisa la causa". Job FAILED with UNEXPECTED_PAGE «CCMA no mostró la última deuda calculada» (01/2026–12/2026).
  Live read-only replay: P04 omits `select#rango` when the range has ≤ 12 períodos (hidden `rango` only); the code
  detected P04 by that selector and always picked 48. Also «Elegir CUIT» lands on P02 and the code re-submitted it.
  Card title `ccam` confirmed. Fixed test-first (RED: 9/15 failing with the live error; GREEN 15/15); `pnpm check`
  exit 0 (arca 197). Commit: the fix commit after this entry.
- L11 User: "Bien, estamos aprobados y testeados en la app corriendo asi que quiero que vayamos con el issue+PR". T5
  live run passed in the app. Issue #120. Stack of four layers: feat/ccma-01 map, feat/ccma-02 design, feat/ccma-03
  operation + short-period fix (`pnpm check` exit 0 on that layer alone), feat/ccma-04 app (top, `Closes #120`).
