import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  FAKE_LOGIN_URL,
  FAKE_PORTAL_URL,
  installFakeArca,
  OFFLINE_LAUNCH_OPTIONS,
  takeEscapedRequests,
} from "../test/fake-arca.ts";
import { loginToArca } from "./login.ts";
import { isArcaSessionAlive } from "./probe.ts";

const signal = new AbortController().signal;
const options = { portalUrl: FAKE_PORTAL_URL, timeoutMs: 2_000 };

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

describe("isArcaSessionAlive", () => {
  it("is false without a session: the portal sends the visitor to the login", async () => {
    await installFakeArca(context, "ok", "clave");
    const page = await context.newPage();
    expect(await isArcaSessionAlive(page, signal, options)).toBe(false);
  });

  it("is true in a new context restored from the saved storage state", async () => {
    await installFakeArca(context, "ok", "clave");
    const page = await context.newPage();
    await loginToArca(page, { cuit: "20111111112", password: "clave" }, signal, {
      loginUrl: FAKE_LOGIN_URL,
      timeoutMs: 2_000,
      pauseBetweenSteps: async () => {},
    });
    const state = await context.storageState();

    const restored = await browser.newContext({ storageState: state });
    try {
      const fake = await installFakeArca(restored, "ok", "clave");
      const restoredPage = await restored.newPage();
      expect(await isArcaSessionAlive(restoredPage, signal, options)).toBe(true);
      expect(fake.passwordSubmissions).toBe(0);
    } finally {
      await restored.close();
    }
  });

  it("is false when the portal lands on /expiredSession and redirects to the login later", async () => {
    await installFakeArca(context, "expired-session", "clave");
    const page = await context.newPage();
    const alive = await isArcaSessionAlive(page, signal, { ...options, timeoutMs: 6_000 });
    expect(alive).toBe(false);
  });

  it("is false when the portal answers without the logged-in header", async () => {
    await context.addCookies([
      { name: "AFIPSID", value: "x", domain: "portalcf.cloud.afip.gob.ar", path: "/" },
    ]);
    await installFakeArca(context, "portal-without-header", "clave");
    const page = await context.newPage();
    expect(await isArcaSessionAlive(page, signal, options)).toBe(false);
  });

  it("maps a 5xx portal to ARCA_UNAVAILABLE", async () => {
    await context.route("**/*", (route) => route.abort("blockedbyclient"));
    await context.route("https://portalcf.cloud.afip.gob.ar/**", (route) =>
      route.fulfill({ status: 503, body: "down" }),
    );
    const page = await context.newPage();
    await expect(isArcaSessionAlive(page, signal, options)).rejects.toMatchObject({
      code: "ARCA_UNAVAILABLE",
    });
  });
});
