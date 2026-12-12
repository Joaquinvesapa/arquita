import type { BrowserContext, Request, Route } from "playwright";

import { CCMA_SERVICE_ID } from "./index.ts";

/**
 * Offline stand-in for the ARCA portal card and CCMA (servicios2.afip.gob.ar/.../ccam/), served
 * through Playwright routing and modelled on docs/arca/ccma.md: the CUIT picker, the CCMA home
 * with its header, P02 «RECÁLCULO DE DEUDA A FECHA» and P04 «ÚLTIMA DEUDA CALCULADA» with the
 * `select#rango` (only for ranges over 12 períodos, as ARCA) and the ajax table with `#mas0` pagination. Synthetic data only.
 */
export interface FakeCcmaMovement {
  subconcepto: string;
  description: string;
  debe?: string;
  haber?: string;
  /** The «Detalle» icon; reimputation rows have none. Defaults to true. */
  icon?: boolean;
}

export interface FakeCcmaGroup {
  /** MM/AAAA. */
  period: string;
  impuesto: string;
  concepto: string;
  movements: FakeCcmaMovement[];
  /** As ARCA prints it, e.g. "(1,234.56)". */
  saldo: string;
}

export interface FakeCcmaOptions {
  /** CUITs listed in `select[name=selectCuit]`, in order. */
  persons: string[];
  /** CUIT shown in the home header instead of the chosen one. */
  headerCuit?: string;
  /** Groups of the calculated period, newest período first. */
  groups?: FakeCcmaGroup[];
  /** Períodos per table page instead of the selected rango (to exercise pagination). */
  pageSize?: number;
  /** P02 answers «CALCULO DE DEUDA» with this alert instead of calculating. */
  alert?: string;
  /** «Elegir CUIT» lands directly on P02 (as live ARCA does) instead of the CCMA home. */
  landOnP02?: boolean;
}

export interface FakeCcma {
  /** CUITs submitted with «Elegir CUIT». */
  selected: string[];
  /** P02 forms submitted to P04. */
  calculations: Array<{ perdesde2: string; perhasta2: string; feccalculo: string }>;
  /** Clicks on «CALCULO DE DEUDA», alerts included. */
  calculateClicks: number;
  /** ARCA's default «FECHA DE CÁLCULO» (today, DD/MM/AAAA). */
  defaultCalculationDate: string;
  /** Table reloads: `rango` (select changed) or `mas` (older page). */
  tableRequests: Array<{ direction: string; rango: string }>;
  /** Requests for P02_ctacte.asp (each one a navigation to the recálculo form). */
  p02Requests: number;
  /** Times the page called `window.print()` (IMPRIMIR). Must stay 0. */
  printRequests: number;
  /** Forbidden pages requested (VOLANTE DE PAGO and friends). Must stay empty. */
  forbidden: string[];
  /** Requests that tried to leave the fake (aborted). Must stay empty. */
  escaped: string[];
}

const BASE = "https://servicios2.afip.gob.ar/tramites_con_clave_fiscal/ccam/";
const FORBIDDEN = /VolPag_ctacte|TransferenciaAportes|F155|F801/i;

const escapedByFake: FakeCcma[] = [];

/** Every request that tried to leave a fake installed since the last call. */
export function takeEscapedCcmaRequests(): string[] {
  const escaped = escapedByFake.flatMap((fake) => [
    ...fake.escaped,
    ...fake.forbidden.map((path) => `forbidden ${path}`),
  ]);
  escapedByFake.length = 0;
  return escaped;
}

const format = (cuit: string) => `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
const html = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>CCMA</title></head><body>${body}</body></html>`;
const td = (value: string) => `<td>${value}</td>`;

/** The `div#contenedor` table for some groups: header row, movements and «Saldo» rows. */
export function ccmaTableHtml(groups: readonly FakeCcmaGroup[], date = "12/12/2026"): string {
  const header = `<tr>${[
    "",
    "Detalle",
    "Período",
    "Impuesto",
    "Concepto",
    "Subcpto",
    "Descripción",
    "Fecha Movimiento",
    "Debe",
    "Haber",
    "Saldo",
  ]
    .map(td)
    .join("")}</tr>`;
  const rows = groups.flatMap((group) => [
    ...group.movements.map(
      (movement) =>
        `<tr>${[
          "&nbsp;",
          movement.icon === false
            ? ""
            : `<img alt="Detalle" onclick="popupDetalle('t', 'OBLIG_PPAL', '${group.period}', '${group.impuesto}', '${group.concepto}', '${movement.subconcepto}')">`,
          group.period,
          group.impuesto,
          group.concepto,
          movement.subconcepto,
          movement.description,
          date,
          movement.debe ?? "",
          movement.haber ?? "",
          "",
        ]
          .map(td)
          .join("")}</tr>`,
    ),
    `<tr>${["&nbsp;", "", group.period, "", "", "", "Saldo", date, "", "", group.saldo]
      .map(td)
      .join("")}</tr>`,
  ]);
  return `<table class="sabana">${header}${rows.join("")}</table>`;
}

function today(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());
}

export async function installFakeCcma(
  context: BrowserContext,
  options: FakeCcmaOptions,
): Promise<FakeCcma> {
  const state: FakeCcma = {
    selected: [],
    calculations: [],
    calculateClicks: 0,
    defaultCalculationDate: today(),
    tableRequests: [],
    printRequests: 0,
    p02Requests: 0,
    forbidden: [],
    escaped: [],
  };
  escapedByFake.push(state);
  const fulfilled = new WeakSet<Request>();
  context.on("requestfinished", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });
  context.on("requestfailed", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });
  const ok = (route: Route, body: string) => {
    fulfilled.add(route.request());
    return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
  };

  const groups = options.groups ?? [];
  const periods = [...new Set(groups.map((group) => group.period))];
  let current: string | undefined;
  let calculationDate = state.defaultCalculationDate;
  let offset = 0;
  let size = 12;

  await context.route("**/*", (route) => route.abort("blockedbyclient"));

  await context.route("https://portalcf.cloud.afip.gob.ar/**", (route) => {
    const panel = `<a class="panel panel-default" title="${CCMA_SERVICE_ID}" role="button" onclick="window.open('${BASE}seleccionaCuit.asp')"><div class="media-body"><h3>CCMA - CUENTA CORRIENTE DE CONTRIBUYENTES MONOTRIBUTISTAS Y AUTONOMOS</h3></div></a>`;
    return ok(
      route,
      html(
        `<nav><a class="navbar-brand" title="Ir al portal de ARCA" href="http://www.afip.gob.ar"></a></nav><div id="list"></div><script>setTimeout(function(){document.getElementById("list").innerHTML=${JSON.stringify(panel)};},200);</script>`,
      ),
    );
  });

  const header = () =>
    `<div class="encabezado"><p>CUIT: ${format(options.headerCuit ?? current ?? "")}</p><p>Tipo de Contribuyente: MONOTRIBUTISTA</p><p>Apellido y Nombre: PERSONA EJEMPLO</p></div>`;
  const menu = `<form name="frm0" method="post"></form><script>function envia(p){document.frm0.action=p;document.frm0.submit();}</script>
<a href="javascript:envia('P02_ctacte.asp')">Recálculo de Deuda a Fecha</a> <a href="javascript:envia('VolPag_ctacte.asp')">Volante de Pago</a>`;

  const table = () => {
    const page = new Set(periods.slice(offset, offset + size));
    const shown = groups.filter((group) => page.has(group.period));
    const minimum = offset + size >= periods.length ? "S" : "N";
    const maximum = offset === 0 ? "S" : "N";
    const arrows =
      minimum === "N" ? `<a id="mas0" href="javascript:cargaSabana('mas')">&gt;&gt;</a>` : "";
    return `${arrows}${ccmaTableHtml(shown, calculationDate)}<input type="hidden" id="existePeriodoMinimo" name="existePeriodoMinimo" value="${minimum}"><input type="hidden" id="existePeriodoMaximo" name="existePeriodoMaximo" value="${maximum}">`;
  };

  const p02 = () =>
    html(`${header()}${menu}<h2>RECÁLCULO DE DEUDA A FECHA</h2>
<form name="frm" method="post" action="P04_ctacte.asp">
<input type="hidden" name="calcula" value="">
PERÍODO DESDE (MM/AAAA) <input name="perdesde2" value="01/2024">
PERÍODO HASTA (MM/AAAA) <input name="perhasta2" value="12/2026">
FECHA DE CÁLCULO <input name="feccalculo" value="${state.defaultCalculationDate}">
<input type="button" name="CalDeud" value="CALCULO DE DEUDA" onclick="valida_fecha_calculo()">
<input type="button" name="PagPrin" value="PÁGINA PRINCIPAL">
</form>
<script>
var fakeAlert = ${JSON.stringify(options.alert ?? null)};
function valida_fecha_calculo(){
  fetch("fake-click", { method: "POST" }).finally(function () {
    if (fakeAlert) { alert(fakeAlert); return; }
    document.frm.calcula.value = "S";
    document.frm.submit();
  });
}
</script>`);

  // ARCA renders «Mostrar N períodos» only when the calculated range has more than 12 períodos;
  // otherwise `rango` is a hidden input with 12 (live run, docs/arca/ccma.md).
  const monthIndex = (label: string) => {
    const [month, year] = label.split("/").map(Number);
    return (year ?? 0) * 12 + (month ?? 0);
  };
  const rangeControl = () => {
    const last = state.calculations.at(-1);
    const months = last ? monthIndex(last.perhasta2) - monthIndex(last.perdesde2) + 1 : 0;
    return months > 12
      ? `Mostrar <select id="rango" name="rango" onchange="consultar('rango')"><option value="12" selected>12</option><option value="24">24</option><option value="36">36</option><option value="48">48</option></select> períodos`
      : `<input type="hidden" id="rango" name="rango" value="12">`;
  };

  const p04 = () =>
    html(`${header()}${menu}<h2>ÚLTIMA DEUDA CALCULADA</h2>
<p>FECHA DE CÁLCULO: ${calculationDate}</p>
<p>PERÍODO TOTAL CALCULADO ${state.calculations.at(-1)?.perdesde2 ?? ""} - ${state.calculations.at(-1)?.perhasta2 ?? ""}</p>
<p>Total Saldo Deudor: 0.00</p><p>Total Saldo Acreedor: 0.00</p>
${rangeControl()}
<div id="contenedor">${table()}</div>
<input type="button" name="IMPR" value="IMPRIMIR" onclick="PrintPage()">
<input type="button" name="NuevoCalc" value="OTRO CÁLCULO">
<input type="button" name="GENVOL" value="VOLANTE DE PAGO" onclick="location.href='VolPag_ctacte.asp'">
<script>
function load(direction){
  var rango = document.getElementById("rango").value;
  fetch("ajax/ConsDeuFecSabana.asp?ingreso=sabana&dir=" + direction + "&rango=" + rango)
    .then(function (r) { return r.text(); })
    .then(function (t) { document.getElementById("contenedor").innerHTML = t; });
}
function consultar(){ load("rango"); }
function cargaSabana(direction){ load(direction); }
function PrintPage(){ if (confirm("Se imprimirá la página solicitada.")) window.print(); }
window.print = function () { fetch("fake-print", { method: "POST" }); };
</script>`);

  await context.route(`${BASE}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/tramites_con_clave_fiscal/ccam/", "");
    const form = new URLSearchParams(request.postData() ?? "");
    if (FORBIDDEN.test(path)) {
      state.forbidden.push(path);
      return ok(route, html("<p>prohibido</p>"));
    }
    if (path === "seleccionaCuit.asp") {
      return ok(
        route,
        html(`<p>Selecciona la CUIT a representar</p>
<form name="frmCuit" method="post" action="${options.landOnP02 ? "P02_ctacte.asp" : "principal.asp"}">
<select name="selectCuit">${options.persons.map((cuit) => `<option value="${cuit}">${format(cuit)}</option>`).join("")}</select>
<input type="button" name="btnEnvia" value="Elegir CUIT" onclick="seleccionaCuit()">
</form><script>function seleccionaCuit(){ document.frmCuit.submit(); }</script>`),
      );
    }
    if (path === "principal.asp" && request.method() === "POST") {
      current = form.get("selectCuit") ?? undefined;
      if (current) state.selected.push(current);
      return ok(route, html(`${header()}${menu}<h2>CCMA</h2>`));
    }
    if (path === "fake-click") {
      state.calculateClicks += 1;
      return ok(route, "");
    }
    if (path === "fake-print") {
      state.printRequests += 1;
      return ok(route, "");
    }
    if (path === "P02_ctacte.asp") {
      const picked = form.get("selectCuit");
      if (picked) {
        current = picked;
        state.selected.push(picked);
      }
      state.p02Requests += 1;
      return ok(route, p02());
    }
    if (path === "P04_ctacte.asp" && request.method() === "POST" && form.get("calcula") === "S") {
      const calculation = {
        perdesde2: form.get("perdesde2") ?? "",
        perhasta2: form.get("perhasta2") ?? "",
        feccalculo: form.get("feccalculo") ?? "",
      };
      state.calculations.push(calculation);
      calculationDate = calculation.feccalculo;
      offset = 0;
      size = options.pageSize ?? 12;
      return ok(route, p04());
    }
    if (path === "ajax/ConsDeuFecSabana.asp") {
      const direction = url.searchParams.get("dir") ?? "";
      const rango = url.searchParams.get("rango") ?? "12";
      state.tableRequests.push({ direction, rango });
      if (direction === "rango") {
        offset = 0;
        size = options.pageSize ?? Number(rango);
      } else if (direction === "mas") {
        offset += size;
      }
      return ok(route, table());
    }
    return route.abort("blockedbyclient");
  });

  return state;
}
