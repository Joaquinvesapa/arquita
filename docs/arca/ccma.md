# CCMA — ARCA screen map

How the `ccma` operation reads a person's «CCMA - Cuenta corriente de contribuyentes
monotributistas y autónomos» debt report for a chosen period and turns it into an Excel, ARCA's
printed page as PDF, or both. Read before changing `packages/arca/src/operations/ccma/`. Template
and rules: `.agents/skills/arca-new-service/`. Specs and the Excel layout:
[`odd/tasks/ccma.md`](../../odd/tasks/ccma.md) (S1–S5). No real CUITs, names or amounts here:
amounts below such as `1,234.56` are illustrative.

| Field         | Value                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operation id  | `ccma`                                                                                                                                                                    |
| Portal card   | `a.panel[role="button"][title="ccam"]` via `openPortalService` (title confirmed in the live run): «CCMA - CUENTA CORRIENTE DE CONTRIBUYENTES MONOTRIBUTISTAS Y AUTONOMOS» |
| Opens in      | popup on `servicios2.afip.gob.ar/tramites_con_clave_fiscal/ccam/`                                                                                                         |
| Person picker | «Selecciona la CUIT a representar», `select[name=selectCuit]` (option value = CUIT digits) + «Elegir CUIT»; always by CUIT value                                          |
| Output        | Excel (one row per período + impuesto, layout in S4) and/or PDF of «ÚLTIMA DEUDA CALCULADA» printed with all períodos shown                                               |
| Files kept    | Excel and PDF: 183 days after the download                                                                                                                                |
| Last verified | 2026-12-12, a monotributista / autónomo client with represented persons                                                                                                   |

Card description (exact): «Exhibe información de Monotributistas y Autónomos detallando
mensualmente pagos, obligaciones, saldos e intereses por período del contribuyente.»

## Flow

| #   | Page (origin + path)                                                       | Action                                            | Selector / URL                                                                                                               | Wait for                                |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 1   | `portalcf.cloud.afip.gob.ar/portal/app/mis-servicios`                      | open the card                                     | `h3` «CCMA - CUENTA CORRIENTE…» / `a.panel` (`openPortalService`)                                                            | popup `domcontentloaded`                |
| 2   | `servicios2.afip.gob.ar/tramites_con_clave_fiscal/ccam/seleccionaCuit.asp` | choose the person by CUIT                         | `select[name=selectCuit]` → `selectOption("<CUIT digits>")`, then `input[name=btnEnvia]` («Elegir CUIT», `seleccionaCuit()`) | header with «CUIT: XX-XXXXXXXX-X»       |
| 3   | `.../ccam/P02_ctacte.asp` (live: «Elegir CUIT» lands here)                 | check the header CUIT                             | «CUIT: XX-XXXXXXXX-X» must equal the target, else `WRONG_PERSON`                                                             | —                                       |
| 4   | same                                                                       | «CUENTA CORRIENTE» → «Recálculo de Deuda a Fecha» | skipped when already on P02 with `form[name=frm]`; else `envia('P02_ctacte.asp')`                                            | `form[name=frm]`                        |
| 5   | `.../ccam/P02_ctacte.asp` «RECÁLCULO DE DEUDA A FECHA»                     | fill the period and date                          | `input[name=perdesde2]`, `input[name=perhasta2]` (MM/AAAA), `input[name=feccalculo]` (DD/MM/AAAA)                            | —                                       |
| 6   | same                                                                       | «CALCULO DE DEUDA»                                | `input[name=CalDeud]` (`valida_fecha_calculo()` → submit with `calcula=S`)                                                   | P04 (URL + `div#contenedor`) or `alert` |
| 7   | `.../ccam/P04_ctacte.asp` «ÚLTIMA DEUDA CALCULADA»                         | show 48 períodos (only if `select#rango` exists)  | `select#rango` → `"48"` (`onchange` `consultar('rango')`)                                                                    | `div#contenedor` table reloaded         |
| 8   | same                                                                       | read the table, page by page                      | `div#contenedor` rows; older: `#mas0`/`#mas1`, newer: `#menos0`/`#menos1`                                                    | table reloaded (synchronous GET)        |
| 9   | same                                                                       | PDF: print the page                               | `page.pdf()` on the P04 page with rango 48 (equivalent to `input[name=IMPR]` «IMPRIMIR»)                                     | —                                       |

Notes:

- **Header** after choosing the person: «CUIT: XX-XXXXXXXX-X», «Tipo de Contribuyente:
  MONOTRIBUTISTA | AUTONOMO», «Apellido y Nombre», «Domicilio», «Dependencia» and a date-time.
  The `select` preselects its first option: never rely on position.
- **Menu** (`js/mm_menu.js`, navigation helper `envia('<page>.asp')`):
  - «CUENTA CORRIENTE» → «Recálculo de Deuda a Fecha» (`P02_ctacte.asp`), «Transferencia de
    Aportes» (`TransferenciaAportes.asp`), «Última Deuda Calculada» (`P04_ctacte.asp`).
  - «CONSULTAS VARIAS» → «Consulta de Saldos» (P05), «Consulta de Pagos efectuados» (P07),
    «Montos a Ingresar por Categoría» (P08), «Histórico de Categorías» (`historico_Cat.asp`),
    «Agenda de Vencimientos», «Detalle de Incentivos», «Bonificación Decreto 561/2019», «Volante
    de Pago» (`VolPag_ctacte.asp`, forbidden), F155, F801.
- **P02 form `frm`:** «PERÍODO DESDE (MM/AAAA)» defaults to 01 of three years back, «PERÍODO
  HASTA (MM/AAAA)» to 12 of the current year, «FECHA DE CÁLCULO» to today (with a calendar icon).
  Other button: «PÁGINA PRINCIPAL».
- **Decisions (S2):** the period is at most 48 months (ARCA shows at most 48 períodos per page,
  so the PDF is one print and matches the Excel); fecha de cálculo = the run date.
- **P04 summary:** «FECHA DE CÁLCULO: DD/MM/AAAA», «PERÍODO TOTAL CALCULADO MM/AAAA - MM/AAAA»,
  «Total Saldo Deudor:» and «Total Saldo Acreedor:», each split into «Obligación Mensual:» and
  «Accesorios:».
- **P04 «FILTRO AVANZADO»:** `perDesde1`, `perHasta1`, `select#MonoAut` «TIPO DE CONTRIBUYENTE»
  (Todos | Autonomo | Monotributo | Domestico), `select#tipoMov` «IMPUESTO» (Todos | 020 | 021 |
  AUT), «Consultar», «Detalle Reafectaciones» (popup). Left at their defaults.
- **`select#rango`** «Mostrar 12 | 24 | 36 | 48 períodos» appears only when the calculated range has
  more than 12 períodos; for up to 12 (live: 01/2026–12/2026) ARCA renders no selector and no
  «Mostrar N períodos», only a hidden input `rango` = 12, and the table is complete
  (`existePeriodoMinimo = S`, no `#mas0`). Detect P04 by its URL and `div#contenedor`, never by the
  selector. When present it resets to 12 after every calculation, so step 7 runs after each
  «CALCULO DE DEUDA».
- **Landing after «Elegir CUIT»:** live ARCA goes straight to `P02_ctacte.asp` with the form; calling
  `envia('P02_ctacte.asp')` there would re-submit the page, so step 4 is skipped.
- **Table loading:** `div#contenedor` is filled by a synchronous GET
  `ajax/ConsDeuFecSabana.asp?periodo=&rango=&monoAut=&tipoMov=&perDesde1=&perHasta1=&periodoMinimo=&periodoMaximo=&ingreso=sabana`
  (script `ajax/ConsDeuFecSabana.js`, `cargaSabana('mas' | 'menos')`). Hidden inputs
  `existePeriodoMinimo` / `existePeriodoMaximo` are `S` when there is nothing older / newer;
  also `periodoMinimo`, `periodoMaximo`, `primerPeriodo`, `ultimoPeriodo`. Page until
  `existePeriodoMinimo = S`.
- **«IMPRIMIR»** (`input[name=IMPR]`, `PrintPage()`): `confirm("Se imprimirá la página
  solicitada.")`, then `window.print()` on the same page. No print CSS: the buttons print too.
- **Other P04 buttons:** `input[name=NuevoCalc]` «OTRO CÁLCULO», «PÁGINA PRINCIPAL», «Beneficio
  Dto. 1866/06» (popup), `input[name=GENVOL]` «VOLANTE DE PAGO» (forbidden).

### Table

Rows have 11 `td`; the first is a spacer. Columns: «Detalle | Período | Impuesto | Concepto |
Subcpto | Descripción | Fecha Movimiento | Debe | Haber | Saldo».

- «Detalle» icon: `img[onclick^=popupDetalle]`,
  `popupDetalle(token, 'OBLIG_PPAL' | 'PAGO' | 'OBLIG_INT', period, impuesto, concepto, subconcepto)`.
  Reimputation and condonación rows have no icon; some pagos have a second icon. Not needed.
- Each (período, impuesto) group ends with a row whose Descripción is «Saldo», with empty
  impuesto and concepto, Fecha = fecha de cálculo and the amount in «Saldo», in parentheses
  when negative (deudor), e.g. `(1,234.56)`.
- Numbers are US format: `1,234.56`.
- Order: período descending; inside a período impuesto 020, 021, AUT.
- **Never recompute the saldo:** in 2 of 125 groups ARCA's saldo ≠ sum(haber) − sum(debe). Take
  ARCA's «Saldo» row as is.

| Code            | Meaning                                   |
| --------------- | ----------------------------------------- |
| impuesto 020    | Monotributo, impositivo                   |
| impuesto 021    | Monotributo / autónomos, seguridad social |
| impuesto AUT    | Autónomo (older periods)                  |
| concepto 019    | obligación mensual                        |
| subconcepto 019 | obligación mensual (capital)              |
| subconcepto 051 | intereses resarcitorios                   |
| subconcepto 052 | intereses capitalizados                   |
| subconcepto 078 | ajustes                                   |

Descriptions seen: «Obligacion Mensual Monot.», «Pago Obligacion Mensual Monot.», «Intereses
Resarcitorios Monot.», «Pago Intereses Resarcitorios Monot.», «Intereses Capitaliz. Monot.
Aut.», «Pago Ajustes Monot. / Auton.», «Crédito Reimput …», «Débito Reimput …», «Débito/Crédito
por Condonacion Titulo I L27653», «Pago por PFP Mis Facilidades Nro …», «Intereses Condonados Ley
Nro 27562», «Ajuste Pago Obligacion Mensual Autonomo.».

### Outputs (S3)

- **Excel:** one sheet, one row per (período, impuesto); layout and format in
  [`odd/tasks/ccma.md`](../../odd/tasks/ccma.md) S4–S5.
- **PDF:** the P04 «ÚLTIMA DEUDA CALCULADA» page printed with rango 48, so all períodos of the
  (≤ 48-month) period are on it.

## Variants

- **Up to 12 períodos** (e.g. 01/2026–12/2026): no `select#rango`; one table page as shown.
- **48 períodos** (e.g. 01/2023–12/2026): one table page with rango 48.
- **Longer periods** (e.g. 01/2018–12/2026, only seen in recon; the operation caps at 48): 3
  pages (48 + 48 + 12) through the `#mas` arrows.
- **Empty period** (e.g. 01/2005–12/2005): totals `0.00`, table header only, no rows. Valid
  result, not an error.
- **Represented persons:** the picker lists the persons the user can represent in CCMA.

## Empty and error states

`alert` texts from P02 (exact); `<hoy>` is today's date:

- «Fecha de cálculo inválida.»
- «La fecha de cálculo debe ser estar comprendida entre <hoy> y <hoy+~1 mes>.»
- «Atención:» followed by one of: «El Período Desde es inválido.», «El Período Hasta es
  inválido.», «El Período Hasta debe ser posterior o igual al Período Desde.», «El Período Desde
  debe ser posterior o igual al 04/2000 y anterior o igual al <hasta>».

Any alert after «CALCULO DE DEUDA» means invalid params: fail the job, never retry blindly.
Session expired, ARCA down and other stop signals: see
`.agents/skills/arca-new-service/references/safety-rules.md`.

## Never touch

- «VOLANTE DE PAGO» (`input[name=GENVOL]` on P04, and the menu entry `VolPag_ctacte.asp`):
  generates a payment slip.
- «Transferencia de Aportes», F155, F801 and every other menu entry outside the flow.
- Side effect accepted: every «CALCULO DE DEUDA» overwrites ARCA's «Última Deuda Calculada» for
  that person (benign; it is what the user would do by hand).

## Open questions

- Represented persons that are not monotributista or autónomo: CCMA may not list them or may
  show an error. Not observed yet.
- How the operation should behave when the target CUIT is not in `select[name=selectCuit]`
  (likely a typed "not represented / service not delegated" failure; to decide).
