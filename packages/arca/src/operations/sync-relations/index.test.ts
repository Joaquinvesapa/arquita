import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ArcaError } from "../../errors.ts";
import { OFFLINE_LAUNCH_OPTIONS } from "../../test/fake-arca.ts";
import {
  FAKE_LOGIN_CUIT,
  FAKE_PORTAL_ORIGIN,
  installFakeRelations,
  type FakeRelations,
  type FakeRelationsOptions,
} from "./fake-relations.ts";
import { readRelations, syncRelations, SYNC_RELATIONS_OPERATION } from "./index.ts";

let browser: Browser;
let context: BrowserContext;
let fake: FakeRelations;

beforeAll(async () => {
  browser = await chromium.launch(OFFLINE_LAUNCH_OPTIONS);
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  context = await browser.newContext();
  fake = { dangerous: [], detailRequests: [], escaped: [] };
});
afterEach(async () => {
  await context.close();
  // Nothing may reach the real ARCA, and nothing may change ARCA state.
  const bad = [...fake.escaped, ...fake.dangerous];
  if (bad.length > 0) throw new Error(`Unexpected requests: ${bad.join(", ")}`);
});

async function run(options?: FakeRelationsOptions) {
  fake = await installFakeRelations(context, options);
  const page = await context.newPage();
  await page.goto(`${FAKE_PORTAL_ORIGIN}/portal/app/`);
  const logs: string[] = [];
  const result = readRelations(
    {
      page,
      client: { id: "c1", cuit: FAKE_LOGIN_CUIT, loginCuit: FAKE_LOGIN_CUIT, name: "Perez" },
      target: { cuit: FAKE_LOGIN_CUIT },
      saveArtifact: () => Promise.reject(new Error("unused")),
      log: (m) => logs.push(m),
      signal: new AbortController().signal,
    },
    { pauseStep: async () => {}, timeoutMs: 3_000 },
  );
  return { result, logs, page };
}

async function errorOf(promise: Promise<unknown>): Promise<ArcaError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof ArcaError)) throw new Error(`expected ArcaError, got ${String(error)}`);
  return error;
}

describe("sync-relations operation", () => {
  it("is internal, takes no params and has a stable id", () => {
    expect(syncRelations.id).toBe(SYNC_RELATIONS_OPERATION);
    expect(SYNC_RELATIONS_OPERATION).toBe("sync-relations");
    expect(syncRelations.internal).toBe(true);
    expect(syncRelations.paramsSchema.safeParse({}).success).toBe(true);
    expect(syncRelations.paramsSchema.safeParse({ x: 1 }).success).toBe(false);
  });

  it("reads representees with their accepted services, sorted by cuit", async () => {
    const { result, logs } = await run();
    await expect(result).resolves.toEqual({
      loginCuit: FAKE_LOGIN_CUIT,
      representees: [
        {
          cuit: FAKE_LOGIN_CUIT,
          name: "PEREZ JUAN",
          services: ["Mis Comprobantes"],
        },
        {
          cuit: "20143923410",
          name: "SUCESION DE NEGRINI SERGIO GERARDO",
          services: ["Mis Comprobantes", "Sistema de Cuentas Tributarias"],
        },
        { cuit: "27160336922", name: null, services: [] },
      ].sort((a, b) => a.cuit.localeCompare(b.cuit)),
    });
    expect(fake.detailRequests).toHaveLength(3);
    // Only counts and step names: no names or CUITs.
    const text = logs.join("\n");
    expect(text).not.toMatch(/\d{11}|PEREZ|NEGRINI|Mis Comprobantes/);
  });

  it("works when ARCA lands directly on main.aspx", async () => {
    const { result } = await run({ directMain: true });
    const value = (await result) as { representees: Array<{ cuit: string; name: string | null }> };
    expect(value.representees.map((r) => r.cuit)).toHaveLength(3);
    // No authority select: the own name comes from the consult header.
    expect(value.representees.find((r) => r.cuit === FAKE_LOGIN_CUIT)?.name).toBe("PEREZ JUAN");
  });

  it("waits for the delayed services list instead of stopping at the header logo", async () => {
    const { result } = await run();
    const value = (await result) as { representees: unknown[] };
    expect(value.representees).toHaveLength(3);
  });

  it("fails with SERVICE_NOT_ENABLED, no retry, when the list lacks adminrel", async () => {
    const { result } = await run({ services: ["mcmp"] });
    const error = await errorOf(result);
    expect(error).toMatchObject({ code: "SERVICE_NOT_ENABLED", retryable: false });
    expect(error.message).toBe(
      "El cliente no tiene habilitado el servicio Administrador de Relaciones en ARCA",
    );
  });

  it("fails with UNEXPECTED_PAGE when the list never renders (header logo is not a service)", async () => {
    const { result } = await run({ noServiceList: true });
    const error = await errorOf(result);
    expect(error).toMatchObject({ code: "UNEXPECTED_PAGE" });
    expect(error.message).toBe("ARCA no mostró la lista de servicios");
  });

  it("fails with UNEXPECTED_PAGE when the consult page has an unknown shape", async () => {
    const { result } = await run({ unknownConsult: true });
    const error = await errorOf(result);
    expect(error).toMatchObject({ code: "UNEXPECTED_PAGE", retryable: false });
  });

  it("fails with UNEXPECTED_PAGE when the login person is not selectable", async () => {
    const { result } = await run({ authority: [{ cuit: "20143923410", name: "OTRO" }] });
    expect(await errorOf(result)).toMatchObject({ code: "UNEXPECTED_PAGE" });
  });
});
