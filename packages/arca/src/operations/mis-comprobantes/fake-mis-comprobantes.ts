import { strToU8, zipSync } from "fflate";
import type { BrowserContext, Request, Route } from "playwright";

import { V1_HEADERS } from "./csv.ts";

/**
 * Offline stand-in for the ARCA portal's service list and the Mis Comprobantes
 * service (v2.2.7), served through Playwright routing. Markup follows the
 * selectors observed on 2026-12-03. Synthetic data only.
 */
export interface FakePerson {
  name: string;
  /** 11 digits. */
  cuit: string;
}

export interface FakeComprobante {
  date: string;
  type: number;
  amount: string;
}

export interface FakeMisComprobantesOptions {
  /** Portal service anchors present for the client. Defaults to mcmp and adminrel. */
  services?: string[];
  /** The portal never renders the services list (only the static header). */
  noServiceList?: boolean;
  /** Persons the picker lists, in order. One person: no picker, straight to the index. */
  persons: FakePerson[];
  /** Comprobantes each kind's CSV holds. Defaults to one per kind. */
  results?: { emitidos?: FakeComprobante[]; recibidos?: FakeComprobante[] };
  /** CUIT shown after "REPRESENTANDO A:" instead of the selected person's. */
  headerCuit?: string;
  /** CUIT of #cuitConsultada's only option instead of the selected person's. */
  optionCuit?: string;
  /**
   * Descriptions the kind page exposes like mcmp.js: `#tipoComprobante` options and the
   * `descTipoComprobante` / `descTipoDoc` functions. Absent: the page has none of them.
   */
  descriptions?: {
    tipoComprobante?: Record<string, string>;
    tipoDoc?: Record<string, string>;
  };
  /** CSV text served instead of the generated one (to simulate a layout change). */
  csvOverride?: string;
}

export interface FakeMisComprobantes {
  /** Positional indexes the picker form submitted. */
  pickedIndexes: number[];
  /** Searches the page sent: kind and the DD/MM/YYYY range of #fechaEmision. */
  queries: Array<{ kind: "E" | "R"; range: string }>;
  csvDownloads: number;
  /** Requests that tried to leave the fake (aborted). Must stay empty. */
  escaped: string[];
}

const escapedByFake: FakeMisComprobantes[] = [];

/** Every request that tried to leave a fake installed since the last call. */
export function takeEscapedMisComprobantesRequests(): string[] {
  const escaped = escapedByFake.flatMap((fake) => fake.escaped);
  escapedByFake.length = 0;
  return escaped;
}

function format(cuit: string): string {
  return `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
}

function html(body: string): string {
  return `<!doctype html><html><head><title>fake</title></head><body>${body}</body></html>`;
}

const MCMP_HOME = "https://fes.afip.gob.ar/mcmp/jsp/index.do";

/** jQuery + daterangepicker stand-in: same calls the operation makes. */
const PICKER_STUB = `
<script>
const input = document.getElementById("fechaEmision");
const picker = {
  start: "", end: "",
  setStartDate(v) { this.start = v; },
  setEndDate(v) { this.end = v; },
};
window.jQuery = () => ({
  data: (name) => (name === "daterangepicker" ? picker : undefined),
  trigger: (event) => { if (event === "apply.daterangepicker") input.value = picker.start + " - " + picker.end; },
});
</script>`;

function resultsScript(kind: "E" | "R", comprobantes: number): string {
  const info =
    comprobantes === 0
      ? "Mostrando registros del 0 al 0 de un total de 0 registros"
      : `Mostrando registros 1 al ${comprobantes} de un total de ${comprobantes}`;
  return `
<script>
document.getElementById("buscarComprobantes").addEventListener("click", async () => {
  const range = input.value;
  await fetch("ajax.do?f=generarConsulta&t=${kind}", { method: "POST", body: new URLSearchParams({ fechaEmision: range }) });
  setTimeout(() => {
    document.getElementById("resultados").innerHTML =
      '<div class="filtro">Filtro Aplicado: ' + range + '</div>' +
      '<div class="dataTables_info">${info}</div>' +
      '<button type="button" title="Exportar como CSV" onclick="window.location.href=\\'descargarComprobantes.do?id=1&tc=${kind}&tf=csv\\'">CSV</button>';
  }, 150);
});
</script>`;
}

export async function installFakeMisComprobantes(
  context: BrowserContext,
  options: FakeMisComprobantesOptions,
): Promise<FakeMisComprobantes> {
  const state: FakeMisComprobantes = {
    pickedIndexes: [],
    queries: [],
    csvDownloads: 0,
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

  const services = options.services ?? ["mcmp", "adminrel"];
  const results = {
    emitidos: options.results?.emitidos ?? [{ date: "2026-11-06", type: 1, amount: "100,50" }],
    recibidos: options.results?.recibidos ?? [{ date: "2026-11-07", type: 18, amount: "14406,12" }],
  };
  const multiple = options.persons.length > 1;
  let current: FakePerson | undefined = multiple ? undefined : options.persons[0];

  const ok = (route: Route, body: string, contentType = "text/html; charset=utf-8") => {
    fulfilled.add(route.request());
    return route.fulfill({ status: 200, contentType, body });
  };

  await context.route("**/*", (route) => route.abort("blockedbyclient"));

  await context.route("https://portalcf.cloud.afip.gob.ar/**", (route) => {
    const panels = services
      .map((id) => {
        const target =
          id === "mcmp" ? MCMP_HOME : "https://servicios1.afip.gov.ar/clavefiscal/adminrel";
        return `<a class="panel panel-default" title="${id}" role="button" onclick="window.open('${target}')"><div class="media p-a-2"><div class="media-body"><h3 class="roboto-font bold h5">${id}</h3><p class="text-muted">Servicio</p></div></div></a>`;
      })
      .join("");
    // Like the real Angular SPA: static header first, the list rendered after load.
    const render = options.noServiceList
      ? ""
      : `<script>setTimeout(function(){document.getElementById("list").innerHTML=${JSON.stringify(panels)};},400);</script>`;
    return ok(
      route,
      html(
        `<nav><a class="navbar-brand" title="Ir al portal de ARCA" href="http://www.afip.gob.ar"></a></nav><h1>Mis servicios</h1><div id="list"></div>${render}`,
      ),
    );
  });

  const header = () => {
    const represented = options.headerCuit ?? current?.cuit ?? "";
    return `<div class="navbar">MIS COMPROBANTES PEREZ JUAN [${format(options.persons[0]!.cuit)}] REPRESENTANDO A: ${current?.name ?? ""} [${format(represented.padEnd(11, "0"))}]</div>`;
  };
  const menu = () =>
    html(
      `${header()}<a href="comprobantesEmitidos.do">Emitidos</a><a href="comprobantesRecibidos.do">Recibidos</a>`,
    );
  const picker = () =>
    html(`<h1>Elegí una persona para ingresar</h1>
<form name="seleccionaEmpresaForm" method="post" action="setearContribuyente.do">
<input type="hidden" id="idcontribuyente" name="idContribuyente" value="">
${options.persons
  .map(
    (person, index) =>
      `<a class="hoverazul" href="#" onclick="document.getElementById('idcontribuyente').value=${index};document.seleccionaEmpresaForm.submit();return false;">${person.name} ${format(person.cuit)}</a>`,
  )
  .join("")}
</form>`);

  /** Recibidos: ARCA's observed 30-column header. Emitidos: receptor columns, no emisor ones. */
  const EMITIDOS_HEADERS = [
    "Fecha de Emisión",
    "Tipo de Comprobante",
    "Punto de Venta",
    "Número Desde",
    "Número Hasta",
    "Cód. Autorización",
    "Tipo Doc. Receptor",
    "Nro. Doc. Receptor",
    "Denominación Receptor",
    "Tipo Cambio",
    "Moneda",
    "Imp. Neto Gravado Total",
    "Total IVA",
    "Imp. Total",
  ];

  const csvFor = (kind: "emitidos" | "recibidos") => {
    if (options.csvOverride !== undefined) return options.csvOverride;
    if (kind === "emitidos") {
      const lines = [EMITIDOS_HEADERS.map((name) => `"${name}"`).join(";")];
      for (const item of results.emitidos) {
        lines.push(
          [
            item.date,
            String(item.type),
            "1",
            "10",
            "10",
            "37430006563501",
            "80",
            "20999999995",
            "SYNTHETIC SA",
            "1,00",
            "$",
            "0,00",
            "0,00",
            item.amount,
          ].join(";"),
        );
      }
      return `${lines.join("\r\n")}\r\n`;
    }
    const lines = [V1_HEADERS.map((name) => `"${name}"`).join(";")];
    const target = current?.cuit ?? "";
    for (const item of results.recibidos) {
      const cells = Array.from({ length: V1_HEADERS.length }, () => "0,00");
      cells[0] = item.date;
      cells[1] = String(item.type);
      cells[2] = "1";
      cells[3] = "10";
      cells[4] = "10";
      cells[5] = "37430006563501";
      cells[6] = "80";
      cells[7] = "30657866330";
      cells[8] = "SYNTHETIC SA";
      cells[9] = "";
      cells[10] = target;
      cells[11] = "1,00";
      cells[12] = "$";
      cells[V1_HEADERS.length - 1] = item.amount;
      lines.push(cells.join(";"));
    }
    return `${lines.join("\r\n")}\r\n`;
  };

  await context.route("https://fes.afip.gob.ar/mcmp/jsp/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/mcmp/jsp/", "");
    if (path === "index.do") return ok(route, multiple && !current ? picker() : menu());
    if (path === "setearContribuyente.do") {
      const index = Number(new URLSearchParams(request.postData() ?? "").get("idContribuyente"));
      state.pickedIndexes.push(index);
      current = options.persons[index];
      return ok(route, menu());
    }
    if (path === "comprobantesEmitidos.do" || path === "comprobantesRecibidos.do") {
      const kind = path === "comprobantesEmitidos.do" ? "E" : "R";
      const count = results[kind === "E" ? "emitidos" : "recibidos"].length;
      const optionCuit = options.optionCuit ?? current?.cuit ?? "";
      const tipos = options.descriptions?.tipoComprobante;
      const docs = options.descriptions?.tipoDoc;
      const descriptionsMarkup = `${
        tipos
          ? `<select id="tipoComprobante"><option value="">Todos</option>${Object.entries(tipos)
              .map(([code, text]) => `<option value="${code}">${text}</option>`)
              .join(
                "",
              )}</select><script>window.descTipoComprobante=function(c){return ${JSON.stringify(tipos)}[c]||"";};</script>`
          : ""
      }${
        docs
          ? `<script>window.descTipoDoc=function(c){return ${JSON.stringify(docs)}[c]||"";};</script>`
          : ""
      }`;
      return ok(
        route,
        html(`${header()}
<input id="fechaEmision" value="02/12/2026 - 02/12/2026">
<select id="cuitConsultada"><option value="${optionCuit}">${optionCuit}</option></select>
<button id="buscarComprobantes" type="button">Buscar</button>
<div id="resultados"></div>
${descriptionsMarkup}${PICKER_STUB}${resultsScript(kind, count)}`),
      );
    }
    if (path === "ajax.do") {
      const params = new URLSearchParams(new URL(request.url()).search);
      const range = new URLSearchParams(request.postData() ?? "").get("fechaEmision") ?? "";
      state.queries.push({ kind: params.get("t") === "E" ? "E" : "R", range });
      return ok(route, JSON.stringify({ datos: { idConsulta: 1 } }), "application/json");
    }
    if (path === "descargarComprobantes.do") {
      state.csvDownloads += 1;
      const kind = new URLSearchParams(new URL(request.url()).search).get("tc") === "E";
      const zip = zipSync({
        "comprobantes_consulta_csv (montos expresados en pesos).csv": strToU8(
          csvFor(kind ? "emitidos" : "recibidos"),
        ),
      });
      fulfilled.add(request);
      return route.fulfill({
        status: 200,
        contentType: "application/zip",
        headers: { "content-disposition": 'attachment; filename="comprobantes_consulta_csv.zip"' },
        body: Buffer.from(zip),
      });
    }
    return route.abort("blockedbyclient");
  });

  return state;
}
