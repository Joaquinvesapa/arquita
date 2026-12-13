/**
 * Manual ARCA login test for one client (odd/tasks/arca-login.md, S4).
 *
 *   pnpm --filter @gestion-arca/worker arca:login-test --client <clientId> [--headless] [--fresh]
 *
 * Reuses the client's saved session when ARCA still accepts it (no clave
 * sent); otherwise logs in once with the stored clave fiscal and saves the new
 * session encrypted. Prints the outcome and the session cookies' names and
 * expiry (never their values). `--fresh` ignores the saved session. A captcha
 * or token prompt is recorded as an outcome, never solved. No tracing, no HAR.
 */
import { parseArgs } from "node:util";

import { ArcaError, browserLaunchOptions } from "@gestion-arca/arca";
import { credentialsKeyFromEnv } from "@gestion-arca/crypto";
import { prisma } from "@gestion-arca/db";
import { chromium } from "playwright";

import { ensureArcaSession, newClientContext, recordJobFailure } from "../arca-session.ts";
import { loadEnv } from "../env.ts";

const { values } = parseArgs({
  options: {
    client: { type: "string" },
    headless: { type: "boolean", default: false },
    fresh: { type: "boolean", default: false },
  },
});
if (!values.client) {
  console.error("Uso: arca:login-test --client <clientId> [--headless] [--fresh]");
  process.exit(2);
}

loadEnv();
const client = await prisma.client.findUnique({
  where: { id: values.client },
  include: { credential: true },
});
if (!client?.credential) {
  console.error("El cliente no existe o no tiene clave fiscal cargada");
  process.exit(2);
}
const credential = values.fresh
  ? { ...client.credential, sessionCiphertext: null, sessionSavedAt: null }
  : client.credential;
const key = credentialsKeyFromEnv();

const browser = await chromium.launch(browserLaunchOptions({ headless: values.headless }));
const { context, restored } = await newClientContext(browser, credential, client.id, key);
const page = await context.newPage();
const started = Date.now();
let exitCode = 0;
try {
  const outcome = await ensureArcaSession(page, credential, client.id, key, restored, {
    signal: new AbortController().signal,
  });
  const url = new URL(page.url());
  const label = outcome === "reused" ? "Sesión reutilizada (sin clave)" : "Login OK";
  console.log(`${label} en ${Date.now() - started} ms -> ${url.origin}${url.pathname}`);
  console.log("Cookies (sin valores):");
  console.table(
    (await context.cookies()).map((c) => ({
      name: c.name,
      domain: c.domain,
      expires: c.expires > 0 ? new Date(c.expires * 1000).toISOString() : "session",
    })),
  );
} catch (error) {
  exitCode = 1;
  if (error instanceof ArcaError) {
    console.log(`${error.code} en ${Date.now() - started} ms: ${error.message}`);
    if (error.diagnostic) console.log(`Detalle de ARCA: ${error.diagnostic}`);
    // A manual run is a single attempt: record it as final.
    await recordJobFailure(client.credential.id, error, { phase: "login", finalAttempt: true });
  } else {
    // Only the name: a Playwright message can include the typed clave.
    console.log(`Error inesperado: ${error instanceof Error ? error.name : "desconocido"}`);
  }
  const url = new URL(page.url());
  console.log(`Pantalla final: ${url.origin}${url.pathname}`);
} finally {
  await browser.close();
  await prisma.$disconnect();
}
process.exit(exitCode);
