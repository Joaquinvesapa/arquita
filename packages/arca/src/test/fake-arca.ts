import type { BrowserContext, LaunchOptions, Request, Route } from "playwright";

/**
 * Launch options for every test browser: a dead proxy, so a request the fake
 * does not fulfill can never reach the real ARCA (routing happens before the
 * network; a request that follows a fulfilled redirect skips routing).
 */
export const OFFLINE_LAUNCH_OPTIONS: LaunchOptions = {
  proxy: { server: "http://127.0.0.1:9" },
};

/**
 * Offline stand-in for ARCA's login, served through Playwright routing. The
 * markup mirrors the real ids observed on 2026-12-03 (form F1, F1:username,
 * F1:btnSiguiente, F1:password, F1:btnIngresar, F1:msg). Synthetic data only.
 */
export type FakeArcaScenario =
  | "ok"
  | "wrong-password"
  | "locked"
  | "captcha"
  | "otp"
  | "unknown-page"
  | "server-error"
  /** The session is dead: the portal lands on /expiredSession, then redirects to the login. */
  | "expired-session"
  /** The portal answers 200 but never shows the logged-in header. */
  | "portal-without-header";

export const FAKE_PORTAL_URL = "https://portalcf.cloud.afip.gob.ar/portal/app/";
export const FAKE_EXPIRED_SESSION_URL =
  "https://portalcf.cloud.afip.gob.ar/portal/app/expiredSession";
/** How long the fake /expiredSession page waits before redirecting to the login. */
export const FAKE_EXPIRED_REDIRECT_DELAY_MS = 3_000;
export const FAKE_LOGIN_URL = "https://auth.afip.gob.ar/contribuyente_/login.xhtml";

function page(body: string): string {
  return `<!doctype html><html><head><title>Acceso con Clave Fiscal - ARCA</title></head><body>${body}</body></html>`;
}

const cuitForm = page(`
<form id="F1" name="F1" method="post" action="/contribuyente_/login.xhtml">
  <label for="F1:username">CUIT/CUIL</label>
  <input id="F1:username" name="F1:username" type="number">
  <span id="F1:msg"></span>
  <input id="F1:btnSiguiente" name="F1:btnSiguiente" type="submit" value="Siguiente">
  <input type="hidden" name="javax.faces.ViewState" value="1:1">
</form>`);

function passwordForm(message = ""): string {
  return page(`
<form id="F1" name="F1" method="post" action="/contribuyente_/login.xhtml">
  <input id="F1:username" name="F1:username" type="text" value="20111111112" readonly>
  <label for="F1:password">TU CLAVE</label>
  <input id="F1:password" name="F1:password" type="password">
  <span id="F1:msg">${message}</span>
  <input id="F1:btnIngresar" name="F1:btnIngresar" type="submit" value="Ingresar">
  <input type="hidden" name="javax.faces.ViewState" value="1:2">
</form>`);
}

const captchaForm = page(`
<form id="F1" name="F1" method="post" action="/contribuyente_/loginCaptcha.xhtml">
  <input id="F1:password" name="F1:password" type="password">
  <div class="g-recaptcha" data-sitekey="test"></div>
  <input id="F1:btnIngresar" name="F1:btnIngresar" type="submit" value="Ingresar">
</form>`);

const otpForm = page(`
<form id="F1" name="F1" method="post" action="/contribuyente_/loginClaveOTP.xhtml">
  <label for="F1:otp">TU TOKEN</label><input id="F1:otp" name="F1:otp" type="text">
</form>`);

export interface FakeArca {
  /** POST bodies ARCA received, so tests can count password submissions. */
  passwordSubmissions: number;
  /** Requests that tried to leave the fake (aborted). Must stay empty. */
  escaped: string[];
}

/**
 * Redirect through the page instead of a fulfilled 3xx: Playwright does not
 * route the request that follows a fulfilled redirect, so it would reach the
 * real ARCA.
 */
function redirectPage(url: string): string {
  return page(`<script>location.replace(${JSON.stringify(url)})</script>`);
}

const installed: FakeArca[] = [];

/** Every request that tried to leave a fake installed since the last call. */
export function takeEscapedRequests(): string[] {
  const escaped = installed.flatMap((fake) => fake.escaped);
  installed.length = 0;
  return escaped;
}

export async function installFakeArca(
  context: BrowserContext,
  scenario: FakeArcaScenario,
  password: string,
): Promise<FakeArca> {
  const state: FakeArca = { passwordSubmissions: 0, escaped: [] };
  installed.push(state);
  // Detection on top of the dead proxy: every request the browser makes must
  // be one a route below fulfilled.
  const fulfilled = new WeakSet<Request>();
  context.on("requestfinished", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });
  context.on("requestfailed", (request) => {
    if (!fulfilled.has(request)) state.escaped.push(request.url());
  });
  const html = (route: Route, body: string, status = 200) => {
    fulfilled.add(route.request());
    return route.fulfill({ status, contentType: "text/html; charset=utf-8", body });
  };

  // Safety net, registered first so the specific routes below win: nothing
  // leaves the test, ever. Tests assert `escaped` stays empty.
  await context.route("**/*", async (route) => {
    await route.abort("blockedbyclient");
  });

  await context.route("https://auth.afip.gob.ar/**", async (route) => {
    const request = route.request();
    if (scenario === "server-error") return html(route, page("<h1>503</h1>"), 503);
    if (request.method() === "GET") return html(route, cuitForm);
    const form = new URLSearchParams(request.postData() ?? "");
    if (!form.has("F1:password")) {
      if (scenario === "captcha") return html(route, captchaForm);
      if (scenario === "unknown-page")
        return html(route, page("<h1>Mantenimiento programado</h1>"));
      return html(route, passwordForm());
    }
    state.passwordSubmissions += 1;
    if (scenario === "otp") return html(route, otpForm);
    if (scenario === "locked") {
      return html(route, passwordForm("Tu clave fiscal se encuentra bloqueada temporalmente."));
    }
    if (scenario === "wrong-password" || form.get("F1:password") !== password) {
      return html(route, passwordForm("Clave o usuario incorrecto."));
    }
    return html(route, redirectPage(`${FAKE_PORTAL_URL}?login=ok`));
  });
  // Like ARCA, the portal hands out its own session cookie after the login and
  // sends visitors without it back to the login page.
  await context.route("https://portalcf.cloud.afip.gob.ar/**", async (route) => {
    const request = route.request();
    const header =
      scenario === "portal-without-header" ? "" : "<header>FAKE USUARIO [20-11111111-2]</header>";
    const portal = page(`${header}<h1>Portal de servicios</h1><p>Bienvenido</p>`);
    if (new URL(request.url()).pathname.endsWith("/expiredSession")) {
      return html(
        route,
        page(
          `<h1>Sesión expirada</h1><script>setTimeout(() => location.replace(${JSON.stringify(FAKE_LOGIN_URL)}), ${FAKE_EXPIRED_REDIRECT_DELAY_MS})</script>`,
        ),
      );
    }
    if (new URL(request.url()).searchParams.get("login") === "ok") {
      fulfilled.add(request);
      return route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        headers: { "set-cookie": "AFIPSID=fake-session; Path=/; Secure" },
        body: portal,
      });
    }
    const cookie = (await request.allHeaders())["cookie"] ?? "";
    if (scenario === "expired-session") return html(route, redirectPage(FAKE_EXPIRED_SESSION_URL));
    if (cookie.includes("AFIPSID=")) return html(route, portal);
    return html(route, redirectPage(FAKE_LOGIN_URL));
  });
  return state;
}
