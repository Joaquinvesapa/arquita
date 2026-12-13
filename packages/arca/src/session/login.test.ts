import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ArcaError } from "../errors.ts";
import {
  FAKE_LOGIN_URL,
  FAKE_PORTAL_URL,
  installFakeArca,
  OFFLINE_LAUNCH_OPTIONS,
  takeEscapedRequests,
  type FakeArcaScenario,
} from "../test/fake-arca.ts";
import { readZipEntries } from "../test/zip.ts";
import { startJobTracing, stopJobTracing } from "../tracing.ts";
import { classifyLoginMessage, loginToArca } from "./login.ts";

const CUIT = "20111111112";
const noPause = async () => {};

let browser: Browser;
let context: BrowserContext;

beforeAll(async () => {
  browser = await chromium.launch(OFFLINE_LAUNCH_OPTIONS);
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  context = await browser.newContext();
});
afterEach(async () => {
  await context.close();
  // Nothing may reach the real ARCA from a test.
  const escaped = takeEscapedRequests();
  if (escaped.length > 0) throw new Error(`Requests left the fake ARCA: ${escaped.join(", ")}`);
});

async function login(scenario: FakeArcaScenario, password = "clave-correcta") {
  const fake = await installFakeArca(context, scenario, "clave-correcta");
  const page = await context.newPage();
  const run = loginToArca(page, { cuit: CUIT, password }, new AbortController().signal, {
    loginUrl: FAKE_LOGIN_URL,
    timeoutMs: 2_000,
    pauseBetweenSteps: noPause,
  });
  return { fake, page, run };
}

async function loginError(scenario: FakeArcaScenario, password?: string): Promise<ArcaError> {
  const { run } = await login(scenario, password);
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof ArcaError)) throw new Error(`expected ArcaError, got ${String(error)}`);
  return error;
}

describe("loginToArca", () => {
  it("logs in with CUIT then password and returns the landing page", async () => {
    const { fake, run } = await login("ok");
    await expect(run).resolves.toEqual({ landingUrl: FAKE_PORTAL_URL });
    expect(fake.passwordSubmissions).toBe(1);
  });

  it("maps a rejected clave to INVALID_CREDENTIALS, submitting it once", async () => {
    const { fake, run } = await login("ok", "otra-clave");
    const error = await run.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ArcaError);
    expect((error as ArcaError).code).toBe("INVALID_CREDENTIALS");
    expect((error as ArcaError).retryable).toBe(false);
    expect(fake.passwordSubmissions).toBe(1);
  });

  it.each([
    ["captcha", "CAPTCHA_REQUIRED"],
    ["otp", "OTP_REQUIRED"],
    ["locked", "ACCOUNT_LOCKED"],
  ] as const)("stops on %s with %s, which needs a person", async (scenario, code) => {
    const error = await loginError(scenario);
    expect(error.code).toBe(code);
    expect(error.needsHuman).toBe(true);
    expect(error.retryable).toBe(false);
  });

  it("does not submit the password when ARCA shows a captcha", async () => {
    const { fake, run } = await login("captcha");
    await run.catch(() => undefined);
    expect(fake.passwordSubmissions).toBe(0);
  });

  it("treats an unknown page as UNEXPECTED_PAGE", async () => {
    expect((await loginError("unknown-page")).code).toBe("UNEXPECTED_PAGE");
  });

  it("treats a 5xx as retryable ARCA_UNAVAILABLE", async () => {
    const error = await loginError("server-error");
    expect(error.code).toBe("ARCA_UNAVAILABLE");
    expect(error.retryable).toBe(true);
  });

  it("never puts the password in an error message", async () => {
    const password = "CANARY-error-7f3c";
    const error = await loginError("ok", password);
    expect(error.message).not.toContain(password);
    expect(error.cause).toBeUndefined();
  });
});

describe("tracing canary", () => {
  /**
   * Every trace entry as text, minus the fake ARCA's own `Route.fulfill` calls:
   * the fake hands out the session cookie, so those lines would always match.
   */
  async function traceText(path: string): Promise<string> {
    const entries = readZipEntries(await readFile(path));
    return [...entries.values()]
      .map((data) => data.toString("latin1"))
      .join("\n")
      .split("\n")
      .filter((line) => !line.includes('"class":"Route"'))
      .join("\n");
  }

  it("a trace started after the login does not contain the clave", async () => {
    const dir = await mkdtemp(join(tmpdir(), "arca-canary-"));
    try {
      const canary = `CANARY-${crypto.randomUUID()}`;
      await installFakeArca(context, "ok", canary);
      const page = await context.newPage();
      await loginToArca(page, { cuit: CUIT, password: canary }, new AbortController().signal, {
        loginUrl: FAKE_LOGIN_URL,
        timeoutMs: 5_000,
        pauseBetweenSteps: noPause,
      });
      await startJobTracing(context);
      await page.reload();
      await page.getByText("Bienvenido").click();
      const path = join(dir, "trace.zip");
      await stopJobTracing(context, path);
      const text = await traceText(path);
      expect(text).toContain("Bienvenido");
      expect(text).not.toContain(canary);
      // Nor the session cookie the portal handed out: failure traces sit on disk.
      expect(text).not.toContain("fake-session");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("the detector works: a trace started before the login does contain it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "arca-canary-"));
    try {
      const canary = `CANARY-${crypto.randomUUID()}`;
      await installFakeArca(context, "ok", canary);
      await startJobTracing(context);
      const page = await context.newPage();
      await loginToArca(page, { cuit: CUIT, password: canary }, new AbortController().signal, {
        loginUrl: FAKE_LOGIN_URL,
        timeoutMs: 5_000,
        pauseBetweenSteps: noPause,
      });
      const path = join(dir, "trace.zip");
      await stopJobTracing(context, path);
      expect(await traceText(path)).toContain(canary);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("classifyLoginMessage", () => {
  it.each([
    ["Clave o usuario incorrecto.", "INVALID_CREDENTIALS"],
    [
      "La clave ingresada es incorrecta. Tu clave será bloqueada luego de 3 intentos",
      "INVALID_CREDENTIALS",
    ],
    ["Tu clave fue bloqueada por intentos incorrectos", "ACCOUNT_LOCKED"],
    ["El CUIT ingresado no es válido", "INVALID_CREDENTIALS"],
    ["Tu clave fiscal se encuentra bloqueada temporalmente.", "ACCOUNT_LOCKED"],
    ["Detectamos actividad anómala en tu cuenta", "ACCOUNT_LOCKED"],
    ["Tu clave está vencida, tenés que cambiar tu clave", "ACCOUNT_LOCKED"],
    ["Algo completamente distinto", "UNEXPECTED_PAGE"],
  ] as const)("%s -> %s", (text, code) => {
    expect(classifyLoginMessage(text).code).toBe(code);
  });

  it("keeps ARCA's own text out of the message shown to the accountant", () => {
    const error = classifyLoginMessage("Texto raro de ARCA con datos 20-11111111-2");
    expect(error.message).not.toContain("Texto raro");
    expect(error.diagnostic).toContain("Texto raro");
  });
});
