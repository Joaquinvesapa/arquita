# ARCA automation research

What this covers: how to automate operations in ARCA (login, forms, downloads) efficiently
without getting claves fiscales blocked. It is for anyone touching `packages/arca` or
`apps/worker`. Research date: 2026-12-03. Sections: legal framework, official channels, the
login flow, bot detection, the behavior profile the worker follows, and the Playwright
architecture.

Tags: **[V]** primary source read; **[S]** search summary only; **[U]** unverified.

## Summary

1. **AFIP Disposición 74/2022 prohibits automating interactive systems** (the clave fiscal
   portal). No tool changes that.
2. **Official web services are the allowed route.** The constancia de inscripción has one
   (`ws_sr_constancia_inscripcion`). Mis Comprobantes does not.
3. **Decision (2026-12-03, extended on 2026-12-28):** the owner accepts the risk and automates the
   portal for the four gestiones: Mis Comprobantes, Constancia de inscripción, Datos registrales
   and CCMA. All follow the conservative [behavior profile](#5-behavior-profile-v0). Client claves
   fiscales stay stored for now and are reviewed once there is a legal opinion.

## 1. Legal framework

- **Disposición 74/2022** (Boletín Oficial 2022-04-28), terms-of-use annex **[V]**
  ([InfoLeg](https://servicios.infoleg.gob.ar/infolegInternet/anexos/360000-364999/364016/norma.htm)):
  - **F.2:** "Se prohíbe el acceso a los sistemas y servicios interactivos de esta
    Administración Federal a través de herramientas automatizadas" (access to interactive
    systems through automated tools is prohibited).
  - **F.3:** ARCA sets access limits for non-interactive services (web services). No values
    are published.
  - **F.5:** on anomalous activity ARCA may notify, reset the clave ("blanqueo"), require a
    second factor or block the clave temporarily. A block cuts every service of that clave,
    delegated ones included.
- ARCA calls the clave fiscal "personal, privada e intransferible" **[V]**
  ([ARCA](https://arca.gob.ar/clavefiscal/ayuda/Consejos-de-seguridad.asp)). The endorsed way
  to act for someone else is delegation through "Administrador de Relaciones".
- Pending legal review: Ley 25.326 (personal data) and whether F.2 covers delegated,
  human-supervised flows.

## 2. Official channels

### Constancia de inscripción: web service

- `ws_sr_constancia_inscripcion`, method `getPersona_v2` **[V]**
  ([manual](https://www.arca.gob.ar/ws/WSCI/manual-ws-sr-ws-constancia-inscripcion.pdf)).
  Replaces the deprecated `ws_sr_padron_a5`.
- Returns data, not a PDF: `datosGenerales`, `domicilioFiscal`, `datosRegimenGeneral`
  (responsable inscripto), `datosMonotributo` and `caracterizacion`. We render the document.
- Authentication through **WSAA** with one X.509 certificate **per accountant** **[V]**
  ([WSAA](https://www.arca.gob.ar/ws/documentacion/wsaa.asp)). The token lasts about 12 hours
  **[S]**.
- **Delegation:** the client names the accountant as representative in Administrador de
  Relaciones; the accountant accepts and links their certificate **[V]**
  ([guide](https://www.arca.gob.ar/ws/WSAA/ADMINREL.DelegarWS.pdf), from 2011). Every call
  carries `cuitRepresentada`, which must be in the token's relations. Requires clave level 3.
- Environments: testing `awshomo.arca.gob.ar`, production `aws.arca.gob.ar`. The testing
  certificate comes from WSASS and needs a natural person's clave.
- The public constancia form exists but has a captcha **[V]**. It is not automated.
- **Correction (2026-12-04):** `cuitRepresentada` is the certificate owner's (accountant's) own
  CUIT and `idPersona` is any CUIT: the padrón is public, so no per-client delegation is needed.
  Not used anyway: the web service returns no verificador, so the gestión "Constancia de
  inscripción" prints ARCA's official constancia from Sistema Registral through the portal
  (see [`odd/tasks/constancia-inscripcion.md`](../odd/tasks/constancia-inscripcion.md)).

### Mis Comprobantes: no web service

- The official catalog has no Mis Comprobantes service **[V]**
  ([catalog](https://www.arca.gob.ar/ws/documentacion/catalogo.asp)). Only one-voucher lookups
  exist (WSCDC, `FECompConsultar`).
- The only bulk source is the portal, an interactive system (F.2).
- In September 2025 ARCA changed the exported Excel layout **[S]**: the parser must be
  versioned.

## 3. The login flow

| Page                  | What it shows                                                    |
| --------------------- | ---------------------------------------------------------------- |
| `login.xhtml`         | CUIT first (`F1:username`, `F1:btnSiguiente`) **[V]**            |
| (same page, step 2)   | Password (`F1:password`, `F1:btnIngresar`), messages in `F1:msg` |
| `loginCaptcha.xhtml`  | Password plus Google reCAPTCHA v2 **[V]**; trigger unknown       |
| `loginClaveOTP.xhtml` | Security token (OTP) for high-level claves **[S]**               |

- Several failed attempts block the clave; secondary sources say 3 to 5 **[S]**.
- Live run (2026-12-03): login in 8 s, no captcha. Session cookies `TS01…` follow the F5 BIG-IP
  pattern, so ARCA likely sits behind an F5 WAF **[U]**. Every cookie is a session cookie: the
  lifetime is server-side.

## 4. Bot detection

What gives an automation away today:

- **Binary:** `headless: true` launches `chromium-headless-shell`, which differs from Chrome in
  many signals (`window.chrome`, permissions). The `chromium` channel runs real Chrome in the
  new headless mode ([Playwright](https://playwright.dev/docs/browsers)). Only headful drops
  the "HeadlessChrome" user agent.
- **`navigator.webdriver`** and Chrome DevTools Protocol artifacts.
- **TLS/HTTP fingerprint:** a separate HTTP client posing as Chrome does not match. All ARCA
  traffic goes through the browser.
- **IP:** DonWeb is an Argentine hosting range (AS27823). No evidence that ARCA blocks it
  **[U]**; measure it.
- **Velocity:** many logins per account or per IP in a short time.

Rejected tools:

| Tool                                        | Why                                                     |
| ------------------------------------------- | ------------------------------------------------------- |
| puppeteer-extra-plugin-stealth              | Unmaintained since 2023; its patches are detectable     |
| Patchright, rebrowser-patches               | Lag behind Playwright 1.65                              |
| Camoufox, nodriver, undetected-chromedriver | Firefox or Python/Selenium; do not fit                  |
| Residential proxies                         | Evade controls and route claves through third parties   |
| Captcha solving                             | Evades a control built against bots                     |
| Managed browsers (Browserbase, etc.)        | Claves pass through a third party                       |
| AI agents at runtime                        | Costly, non-deterministic; only for repairing selectors |

## 5. Behavior profile v0

Starting values, tuned by measuring. Implemented in `packages/arca/src/pacing.ts`,
`packages/arca/src/queue.ts` and `apps/worker`.

- **Concurrency:** one ARCA session at a time, across all clients (`WORKER_CONCURRENCY=1`). This
  is a fixed rule (owner's decision, 2026-12-28): do not raise it to go faster. One active job per
  client (`singleton` queue keyed by client id).
- **Logins:** started 45 to 120 seconds apart at random. One password submission per attempt;
  no automatic retry on a wrong clave.
- **Inside a session:** 1.5 to 4 seconds between page transitions.
- **Session:** encrypted `storageState` per client, reused for up to 30 minutes (a session was
  observed dead ~40 minutes after its login). Log in again when the portal shows
  `/expiredSession`, redirects to the login, or the logged-in header is missing.
- **Retries:** only `ARCA_UNAVAILABLE` and `BROWSER_CRASHED`, twice, with growing random delay
  (60 s to 15 min).
- **Stop signals:** captcha, token prompt, "blanqueo", lock, "actividad anómala" or an unknown
  page. The job fails with a message for the accountant and is never retried; the saved
  session is dropped.
- **Not implemented yet:** pausing the queue after repeated failures (3 `ARCA_UNAVAILABLE` in
  10 minutes → 15-minute pause), a 24-hour quarantine per CUIT after a lock, and night-time
  bulk runs.

## 6. Playwright architecture

- **Browser:** one per worker, one context per job (isolation). `chromium` channel, headful
  under Xvfb in Docker. No custom flags, no fake user agent.
- **Secrets out of artifacts:** Playwright cannot mask secrets in traces, and its error call
  logs include typed values. Tracing starts after the login, without snapshots (the network
  log carries session cookies); no HAR; `ArcaError` never keeps the Playwright error; pg-boss
  only receives an error code. A canary test checks the clave is absent from traces.
- **Browser crashes:** retryable (`BROWSER_CRASHED`).
- **Queue:** pg-boss cannot change an existing queue's policy, hence the new
  `arca-operation-job` queue. pg-boss can run a job twice, so jobs must be idempotent.
- **Downloads:** register `waitForEvent('download')` before the click and save before closing
  the context (files are deleted when it closes).
- **Logs:** an allowlist of fields only (job, internal client id, step, duration, error code).
  No URLs with parameters, no page text.
- **Tests:** a fake ARCA served through Playwright routing, a dead proxy so no request reaches
  the real site, never recordings of real clients.

## 7. Open questions

- Current annex text and a legal opinion on F.2 and Ley 25.326.
- What triggers the captcha and the real lock threshold.
- Whether Mis Comprobantes is delegable and at which clave level.
- Whether a new login for the same CUIT invalidates other sessions.
- Memory per context on the VPS and the success rate from its IP.
- Whether a constancia rendered from web service data is enough for clients.
