import type { BrowserContext, Route } from "playwright";

/**
 * Offline stand-in for the ARCA portal and the Administrador de Relaciones, served
 * through Playwright routing. Markup mirrors what was observed on 2026-12-03.
 * Synthetic data only. It records every request that would change ARCA state.
 */
export const FAKE_LOGIN_CUIT = "20111111112";
export const FAKE_PORTAL_ORIGIN = "https://portalcf.cloud.afip.gob.ar";
const ADMINREL = "https://serviciosweb.afip.gob.ar/claveFiscal/adminRel";

export interface FakeRepresentee {
  cuit: string;
  /** Rows of its detail table: [representante, servicio, aceptada]. */
  rows: Array<[string, string, string]>;
}

export interface FakeRelationsOptions {
  /** Services shown on mis-servicios (anchor titles). */
  services?: string[];
  /** Persons in the authority select, "NAME[dashed cuit]". */
  authority?: Array<{ cuit: string; name: string }>;
  representees?: FakeRepresentee[];
  /** Makes the Consultar page render something unknown. */
  unknownConsult?: boolean;
  /** The portal never renders the services list (only the static header). */
  noServiceList?: boolean;
  /** Skip selectAuthority and land directly on main.aspx. */
  directMain?: boolean;
}

export interface FakeRelations {
  /** Requests that would revoke, add or adhere: must stay empty. */
  dangerous: string[];
  /** Detail pages requested. */
  detailRequests: string[];
  escaped: string[];
}

export function dashed(cuit: string): string {
  return `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
}

function html(route: Route, body: string): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: `<!doctype html><html><body>${body}</body></html>`,
  });
}

export const DEFAULT_REPRESENTEES: FakeRepresentee[] = [
  {
    cuit: "20143923410",
    rows: [
      [FAKE_LOGIN_CUIT, "Mis Comprobantes", "SI"],
      [FAKE_LOGIN_CUIT, "Mis Comprobantes", "SI"],
      [FAKE_LOGIN_CUIT, "Sistema de Cuentas Tributarias", "SI"],
      [FAKE_LOGIN_CUIT, "Servicio Pendiente", "NO"],
      ["27999999995", "Servicio De Otro", "SI"],
    ],
  },
  { cuit: FAKE_LOGIN_CUIT, rows: [[FAKE_LOGIN_CUIT, "Mis Comprobantes", "SI"]] },
  { cuit: "27160336922", rows: [["27999999995", "Solo Otro", "SI"]] },
];

export const DEFAULT_AUTHORITY = [
  { cuit: FAKE_LOGIN_CUIT, name: "PEREZ JUAN" },
  { cuit: "20143923410", name: "SUCESION DE NEGRINI SERGIO GERARDO" },
];

export async function installFakeRelations(
  context: BrowserContext,
  options: FakeRelationsOptions = {},
): Promise<FakeRelations> {
  const services = options.services ?? ["mcmp", "adminrel", "other"];
  const authority = options.authority ?? DEFAULT_AUTHORITY;
  const representees = options.representees ?? DEFAULT_REPRESENTEES;
  const state: FakeRelations = { dangerous: [], detailRequests: [], escaped: [] };

  await context.route("**/*", async (route) => {
    state.escaped.push(route.request().url());
    await route.abort("blockedbyclient");
  });

  await context.route(`${FAKE_PORTAL_ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/mis-servicios")) {
      const panels = services
        .map((s) => {
          const target =
            s === "adminrel" ? `${ADMINREL}/selectAuthority.aspx` : `${ADMINREL}/other.aspx`;
          return `<a class="panel panel-default" title="${s}" role="button" onclick="window.open('${target}')"><div class="media p-a-2"><div class="media-body"><h3 class="roboto-font bold h5">${s}</h3><p class="text-muted">Servicio</p></div></div></a>`;
        })
        .join("");
      // Like the real Angular SPA: static header first, the list rendered after load.
      const render = options.noServiceList
        ? ""
        : `<script>setTimeout(function(){document.getElementById("list").innerHTML=${JSON.stringify(panels)};},400);</script>`;
      return html(
        route,
        `<nav><a class="navbar-brand" title="Ir al portal de ARCA" href="http://www.afip.gob.ar"></a></nav><h1>Mis servicios</h1><div id="list"></div>${render}`,
      );
    }
    return html(route, "<h1>Portal</h1>");
  });

  await context.route(`${ADMINREL}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/").pop() ?? "";
    const post = request.postData() ?? "";
    if (/cmdNuevaRelacion|cmdAgregarServicio|revocar/i.test(`${url.search}${post}`)) {
      state.dangerous.push(request.url());
      return html(route, "<h1>changed</h1>");
    }
    if (/revocar/i.test(path)) {
      state.dangerous.push(request.url());
      return html(route, "<h1>revoked</h1>");
    }
    const main = `<h1>Administrador de Relaciones</h1>
      <form method="post" action="main.aspx">
        <input type="submit" id="cmdAgregarServicio" name="cmdAgregarServicio" value="Adherir Servicio">
        <input type="submit" id="cmdNuevaRelacion" name="cmdNuevaRelacion" value="Nueva Relación">
      </form>
      <a href="tx.CLA.verDatosUsuario.aspx"><img alt="Consultar"></a>`;
    if (path === "selectAuthority.aspx") {
      if (options.directMain) return html(route, main);
      const opts = authority
        .map((a) => `<option value="${a.cuit}">${a.name}[${dashed(a.cuit)}]</option>`)
        .join("");
      return html(
        route,
        `<p>Por favor seleccione el contribuyente para el que va a operar este servicio</p>
        <form method="post" action="main.aspx">
          <select id="tblAutoridadAplicacion_cmbCont" name="tblAutoridadAplicacion:cmbCont"
            onchange="this.form.submit()"><option value="">-- Seleccione --</option>${opts}</select>
        </form>`,
      );
    }
    if (path === "main.aspx") return html(route, main);
    if (path === "tx.CLA.verDatosUsuario.aspx") {
      if (options.unknownConsult) return html(route, "<h1>Mantenimiento</h1>");
      const expanded = post.includes("cmbMostrarRepresentados");
      const links = representees
        .map(
          (r) =>
            `<tr><td>${dashed(r.cuit)}</td><td><a href="tx.CLA.verDetalleRelacion.aspx?usu=${FAKE_LOGIN_CUIT}&r=${r.cuit}">Ver</a></td></tr>`,
        )
        .join("");
      return html(
        route,
        `<h1>Consulta de Usuario</h1>
        <p>Usuario Representado: PEREZ JUAN [${dashed(FAKE_LOGIN_CUIT)}]</p>
        <p>Nivel de Registración: 3</p>
        <form method="post" action="tx.CLA.verDatosUsuario.aspx">
          <input type="image" id="cmbMostrarRepresentantes" name="cmbMostrarRepresentantes" alt="x">
          <input type="image" id="cmbMostrarRepresentados" name="cmbMostrarRepresentados" alt="y">
        </form>
        ${expanded ? `<table><tr><th>Representados por el Usuario</th></tr>${links}</table>` : ""}`,
      );
    }
    if (path === "tx.CLA.verDetalleRelacion.aspx") {
      state.detailRequests.push(request.url());
      const r = url.searchParams.get("r");
      const found = representees.find((x) => x.cuit === r);
      const rows = (found?.rows ?? [])
        .map(
          ([rep, service, accepted]) =>
            `<tr><td>${r}</td><td>${rep}</td><td>${r}</td><td>${service}</td><td>SI</td><td>${accepted}</td><td><a href="tx.CLA.revocar.aspx?r=${r}">Revocar</a></td></tr>`,
        )
        .join("");
      return html(
        route,
        `<table><tr><th>Representado</th><th>Representante</th><th>Autorizante</th><th>Servicio</th><th>Delegable</th><th>Aceptada</th><th>Revocar</th></tr>${rows}</table>`,
      );
    }
    return html(route, "<h1>Otra pantalla</h1>");
  });
  return state;
}
