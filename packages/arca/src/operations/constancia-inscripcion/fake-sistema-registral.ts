import { zlibSync } from "fflate";
import type { BrowserContext, Request, Route } from "playwright";

/**
 * Offline stand-in for the ARCA portal's service list and Sistema Registral
 * (padron-puc-consulta-internet) on seti.afip.gob.ar, served through Playwright
 * routing. Follows the flow observed live on 2026-12-04; the "Opción - Monotributo" page
 * (seen 2026-12-14) keeps the Inscripción layout with its own title.
 * Synthetic data only.
 */
export interface FakePerson {
  name: string;
  /** 11 digits. */
  cuit: string;
}

export interface FakeSistemaRegralOptions {
  /** Persons the chooser lists, in order. One person: no chooser, straight to the index. */
  persons: FakePerson[];
  /** CUITs of persons ARCA shows as monotributista (the tipo selector appears). */
  monotributistas?: string[];
  /**
   * CUITs of monotributistas ARCA sends straight to the Constancia de Opción, with no tipo
   * selector and no Inscripción (seen 2026-12-14).
   */
  opcionDirect?: string[];
  /** CUIT shown in the "Representando a" header instead of the selected person's. */
  headerCuit?: string;
  /** CUIT printed on the constancia instead of the selected person's. */
  constanciaCuit?: string;
  /** The constancia page lacks the IMPRIMIR PANTALLA button. */
  withoutPrintButton?: boolean;
  /** Constancias that omit the vigencia and verificador lines. */
  withoutVerifier?: Array<"inscripcion" | "opcion-monotributo">;
  /**
   * Serve the person index the way ARCA does for «Datos registrales» (2026-12-10): the content in
   * `iframe#iconte`, a «Consulta» tab hiding the INGRESAR of «Datos registrales» and the Vaadin
   * app at /listasabana-web/home. Off by default so the constancia pages stay as they were.
   */
  contentFrame?: boolean;
  /** CUIT written in the exported report (and its file name) instead of the working CUIT. */
  reportCuit?: string;
  /** CUITs printed in the report text; defaults to `[reportCuit ?? <CUIT of the src name>]`. */
  reportCuits?: string[];
  /** CUIT in the window iframe `src` file name `resumen_<CUIT>.pdf` instead of the working CUIT. */
  srcCuit?: string;
  /**
   * How EXPORTAR answers: the PDF (default), a non-PDF page, no window at all, a PDF GET that
   * never answers, or a window whose iframe `src` is on another origin.
   */
  exportResult?: "pdf" | "not-pdf" | "no-window" | "hang" | "cross-origin";
}

export interface FakeSistemaRegral {
  /** `idPersona` of every ResponsiveIndexInternetAction.do request. */
  pickedPersons: string[];
  /** Every path under /padron-puc-consulta-internet/ the page requested. */
  requested: string[];
  /** `tipoCertificado` values submitted, in order. */
  submittedTypes: string[];
  /** Requests that tried to leave the fake (aborted). Must stay empty. */
  escaped: string[];
  /** `cuitDeTrabajo` of every POST to /listasabana-web/home. */
  workingCuits: string[];
  /** Bytes of every PDF the export connector served, in order. */
  servedReports: Uint8Array[];
  /** Script `fetch`es (not iframe loads) of the report, same-origin or not. */
  reportFetches: string[];
}

const escapedByFake: FakeSistemaRegral[] = [];

/** Every request that tried to leave a fake installed since the last call. */
export function takeEscapedSistemaRegistralRequests(): string[] {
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

const BASE = "https://seti.afip.gob.ar/padron-puc-consulta-internet/";
const LISTASABANA = "https://seti.afip.gob.ar/listasabana-web/";
const OTHER_ORIGIN = "https://otro.example.com";

// The window iframe loads the report as a document; a script `fetch` is the download.
const isScriptFetch = (request: Request) => request.resourceType() === "fetch";

/** A small valid one-page PDF whose compressed content stream prints `CUIT/CUIL <CUIT>`. */
export function fakeReportPdf(cuit: string | string[]): Uint8Array {
  const lines = (Array.isArray(cuit) ? cuit : [cuit])
    .map((value) => `0 -20 Td (CUIT/CUIL ${format(value)}) Tj`)
    .join(" ");
  const content = zlibSync(
    new TextEncoder().encode(
      `BT /F1 12 Tf 40 500 Td (REFLEJO DE DATOS REGISTRADOS) Tj ${lines} ET`,
    ),
  );
  const parts: Array<string | Uint8Array> = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    parts.push(part);
    length += typeof part === "string" ? Buffer.byteLength(part, "latin1") : part.byteLength;
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const object = (id: number, body: string | Uint8Array, dict?: string) => {
    offsets[id] = length;
    if (typeof body === "string") return push(`${id} 0 obj\n${body}\nendobj\n`);
    push(`${id} 0 obj\n${dict}\nstream\n`);
    push(body);
    push("\nendstream\nendobj\n");
  };
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    3,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  );
  object(4, content, `<< /Length ${content.byteLength} /Filter /FlateDecode >>`);
  object(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const xref = length;
  push(
    `xref\n0 6\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
      .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return Buffer.concat(
    parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : part)),
  );
}

export async function installFakeSistemaRegistral(
  context: BrowserContext,
  options: FakeSistemaRegralOptions,
): Promise<FakeSistemaRegral> {
  const state: FakeSistemaRegral = {
    pickedPersons: [],
    requested: [],
    submittedTypes: [],
    escaped: [],
    workingCuits: [],
    servedReports: [],
    reportFetches: [],
  };
  escapedByFake.push(state);
  const fulfilled = new WeakSet<Request>();
  context.on("requestfinished", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });
  context.on("requestfailed", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });

  const multiple = options.persons.length > 1;
  let current: FakePerson | undefined = multiple ? undefined : options.persons[0];

  const ok = (route: Route, body: string) => {
    fulfilled.add(route.request());
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body,
    });
  };

  await context.route("**/*", (route) => route.abort("blockedbyclient"));

  await context.route("https://portalcf.cloud.afip.gob.ar/**", (route) => {
    const panel = `<a class="panel panel-default" title="padron-puc-consulta-internet" role="button" onclick="window.open('${BASE}AccessPointAction.do')"><div class="media p-a-2"><div class="media-body"><h3>SISTEMA REGISTRAL</h3></div></div></a>`;
    return ok(
      route,
      html(
        `<nav><a class="navbar-brand" title="Ir al portal de ARCA" href="http://www.afip.gob.ar"></a></nav><h1>Mis servicios</h1><div id="list"></div><script>setTimeout(function(){document.getElementById("list").innerHTML=${JSON.stringify(panel)};},300);</script>`,
      ),
    );
  });

  // Live layout (2026-12-04): the logged-in user's name, then "Representando a", the
  // represented name, the logged-in user's CUIT and only then the represented CUIT.
  const login = options.persons[0];
  const header = () => {
    const represented = options.headerCuit ?? current?.cuit ?? "";
    return `<div class="header"><span>${login?.name ?? ""}</span><span>Representando a</span> <b>${current?.name ?? ""}</b><div>CUIT ${format((login?.cuit ?? "").padEnd(11, "0"))}</div> <div>CUIT ${format(represented.padEnd(11, "0"))}</div><a>Salir</a> <a>Cambiar representado</a></div>`;
  };
  const index = () =>
    html(
      options.contentFrame
        ? `${header()}<iframe id="iconte" name="contenido" src="ContenidoInternetAction.do?idPersona=${current?.cuit ?? ""}" style="width:100%;height:600px"></iframe>`
        : `${header()}<ul><li><a href="ConstanciaForwardAction.do">Constancia de Inscripción</a></li><li><a href="ModificarDatosAction.do">Modificar datos</a></li></ul>`,
    );
  // «Trámites» is open by default; «Consulta» hides «Datos registrales» until its tab is opened.
  const contenido = () =>
    html(`<ul class="nav"><li><a href="#1">Trámites</a></li><li><a href="#2">Consulta</a></li></ul>
<div id="tab1"><a href="ModificarDatosAction.do">MODIFICAR CORREO</a></div>
<div id="tab2" style="display:none"><h3>Datos registrales</h3><a onclick="DoPost();" class="btn">INGRESAR</a>
<form name="myForm" method="post" action="/listasabana-web/home?cuitDeTrabajo=${current?.cuit ?? ""}" target="contenido"><input type="hidden" name="x" value="1"></form></div>
<script>
function DoPost(){ document.myForm.submit(); }
document.querySelector('a[href="#2"]').addEventListener("click", function (event) {
  event.preventDefault();
  document.getElementById("tab1").style.display = "none";
  document.getElementById("tab2").style.display = "block";
});
</script>`);

  // Vaadin 7 renders the app with scripts; EXPORTAR opens a window whose iframe shows the PDF
  // through a connector URL with ids that change on every export.
  let connector = 0;
  const vaadin = (cuit: string) =>
    html(`<div class="v-app"><div class="v-button" role="button" tabindex="0" id="volver"><span class="v-button-wrap"><span class="v-button-caption">VOLVER</span></span></div>
<div class="v-button" role="button" tabindex="0" id="exportar"><span class="v-button-wrap"><span class="v-button-caption">EXPORTAR</span></span></div></div>
<script>
var exportResult = ${JSON.stringify(options.exportResult ?? "pdf")};
var cuit = ${JSON.stringify(options.srcCuit ?? cuit)};
var origin = ${JSON.stringify(options.exportResult === "cross-origin" ? OTHER_ORIGIN : "")};
var connector = ${connector};
document.getElementById("exportar").addEventListener("click", function () {
  if (exportResult === "no-window") return;
  setTimeout(function () {
    connector += 1;
    var win = document.createElement("div");
    win.className = "v-window";
    win.innerHTML = '<div class="v-browserframe"><iframe src="' + origin + '/listasabana-web/home/APP/connector/0/' + connector + '/source/resumen_' + cuit + '.pdf"></iframe></div>';
    document.body.appendChild(win);
  }, 200);
});
</script>`);

  await context.route(`${OTHER_ORIGIN}/**`, async (route) => {
    const request = route.request();
    fulfilled.add(request);
    if (isScriptFetch(request)) state.reportFetches.push(request.url());
    return route.fulfill({ status: 200, contentType: "text/html", body: html("<p>otro</p>") });
  });

  await context.route(`${LISTASABANA}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/listasabana-web/", "");
    if (path === "home" && request.method() === "POST") {
      const cuit = url.searchParams.get("cuitDeTrabajo") ?? "";
      state.workingCuits.push(cuit);
      connector += 10;
      return ok(route, vaadin(cuit));
    }
    const source = /^home\/APP\/connector\/0\/\d+\/source\/resumen_(\d{11})\.pdf$/.exec(path);
    if (source && request.method() === "GET") {
      fulfilled.add(request);
      if (isScriptFetch(request)) state.reportFetches.push(request.url());
      // Never answers: the request stays pending until the page or context closes.
      if (options.exportResult === "hang") return new Promise<void>(() => undefined);
      if (options.exportResult === "not-pdf") {
        return route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: html("<p>Error</p>"),
        });
      }
      const cuit = options.reportCuit ?? source[1] ?? "";
      const body = fakeReportPdf(options.reportCuits ?? cuit);
      state.servedReports.push(body);
      return route.fulfill({
        status: 200,
        contentType: "application/pdf",
        headers: { "content-disposition": `inline; filename="resumen_${cuit}.pdf"` },
        body: Buffer.from(body),
      });
    }
    return route.abort("blockedbyclient");
  });

  const chooser = () =>
    html(
      `<h1>Elegí una persona para ingresar</h1>${options.persons
        .map(
          (person) =>
            `<a href="ResponsiveIndexInternetAction.do?idPersona=${person.cuit}">${person.name} ${format(person.cuit)}</a>`,
        )
        .join("")}`,
    );

  const constancia = (tipo: "inscripcion" | "opcion-monotributo") => {
    const cuit = format((options.constanciaCuit ?? current?.cuit ?? "").padEnd(11, "0"));
    // Titles as ARCA prints them (Opción seen 2026-12-14).
    const title =
      tipo === "inscripcion"
        ? "CONSTANCIA DE INSCRIPCION"
        : "CONSTANCIA DE OPCIÓN</h1><h2>Régimen Simplificado para Pequeños Contribuyentes";
    const verifier = options.withoutVerifier?.includes(tipo)
      ? ""
      : `<p>Vigencia de la presente constancia:&nbsp; 01-12-2026 &nbsp;a&nbsp; 31-12-2026</p><table><tr><td>Hora</td><td>10:20:30</td><td>Verificador</td><td>${tipo === "inscripcion" ? "111111111111" : "222222222222"}</td></tr></table>`;
    return html(
      `<a href="javascript:history.back()">VOLVER</a>${options.withoutPrintButton ? "" : '<a href="javascript:self.print()">IMPRIMIR PANTALLA</a>'}<h1>${title}</h1><p>CUIT: ${cuit}</p>${verifier}`,
    );
  };
  const selector = () =>
    html(`<form method="post" action="ConstanciaDispatcherAction.do?cuit=${current?.cuit}">
<select name="tipoCertificado"><option value="1">Inscripción</option><option value="2">Opción - Monotributo</option></select>
<input type="submit" value="Consultar"></form>`);

  await context.route(`${BASE}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/padron-puc-consulta-internet/", "");
    state.requested.push(path);
    if (path === "AccessPointAction.do") return ok(route, multiple ? chooser() : index());
    if (path === "ResponsiveIndexInternetAction.do") {
      const id = url.searchParams.get("idPersona") ?? "";
      state.pickedPersons.push(id);
      current = options.persons.find((person) => person.cuit === id);
      return ok(route, index());
    }
    if (path === "ContenidoInternetAction.do" && options.contentFrame)
      return ok(route, contenido());
    // ARCA redirects Forward to Dispatcher; a request that follows a fulfilled redirect skips
    // routing, so the fake serves the same page from both paths.
    if (path === "ConstanciaForwardAction.do" || path === "ConstanciaDispatcherAction.do") {
      if (options.opcionDirect?.includes(current?.cuit ?? "")) {
        return ok(route, constancia("opcion-monotributo"));
      }
      const isMonotributista = options.monotributistas?.includes(current?.cuit ?? "") ?? false;
      if (!isMonotributista) return ok(route, constancia("inscripcion"));
      if (request.method() !== "POST") return ok(route, selector());
      const type = new URLSearchParams(request.postData() ?? "").get("tipoCertificado") ?? "";
      state.submittedTypes.push(type);
      return ok(route, constancia(type === "2" ? "opcion-monotributo" : "inscripcion"));
    }
    return route.abort("blockedbyclient");
  });

  return state;
}
