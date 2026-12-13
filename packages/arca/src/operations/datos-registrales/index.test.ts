import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { ArtifactInput, OperationContext } from "../../operation.ts";
import { deleteAfterFor } from "../../retention.ts";
import { OFFLINE_LAUNCH_OPTIONS } from "../../test/fake-arca.ts";
import {
  fakeReportPdf,
  installFakeSistemaRegistral,
  takeEscapedSistemaRegistralRequests,
  type FakeSistemaRegralOptions,
} from "../constancia-inscripcion/fake-sistema-registral.ts";
import { createDatosRegistrales, DATOS_REGISTRALES_OPERATION, datosRegistrales } from "./index.ts";

const OWN = "20111111112";
const SUCESION = "23333333339";
const OTHER = "30222222224";
const persons = [
  { name: "PEREZ JUAN", cuit: OWN },
  { name: "SUCESION TEST", cuit: SUCESION },
];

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
  const escaped = takeEscapedSistemaRegistralRequests();
  if (escaped.length > 0) throw new Error(`Requests left the fake ARCA: ${escaped.join(", ")}`);
});

const operation = createDatosRegistrales({ timeoutMs: 3_000, pauseBetweenSteps: async () => {} });

async function execute(
  fakeOptions: Omit<FakeSistemaRegralOptions, "contentFrame">,
  target: string,
  signal: AbortSignal = new AbortController().signal,
) {
  const fake = await installFakeSistemaRegistral(context, { ...fakeOptions, contentFrame: true });
  const page = await context.newPage();
  const saved: ArtifactInput[] = [];
  const operationContext: OperationContext = {
    page,
    client: { id: "client-1", cuit: OWN, loginCuit: OWN, name: "PEREZ JUAN" },
    target: { cuit: target },
    saveArtifact: async (input) => {
      saved.push(input);
      return {
        kind: input.kind,
        path: `/x/${input.fileName}`,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.data.byteLength,
      };
    },
    log: () => undefined,
    signal,
  };
  return { fake, saved, page, run: operation.run(operationContext, {}) };
}

const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
}).format(new Date());

describe("datos-registrales operation definition", () => {
  it("is a public gestión without params that keeps each PDF 183 days", () => {
    expect(DATOS_REGISTRALES_OPERATION).toBe("datos-registrales");
    expect(datosRegistrales.id).toBe("datos-registrales");
    expect(datosRegistrales.label).toBe("Datos registrales");
    expect(datosRegistrales.internal).toBeUndefined();
    expect(datosRegistrales.paramsSchema.safeParse({}).success).toBe(true);
    expect(datosRegistrales.paramsSchema.safeParse({ period: "2026-11" }).success).toBe(false);
    const savedAt = new Date("2026-12-10T12:00:00.000Z");
    expect(deleteAfterFor(datosRegistrales, { kind: "datos-registrales-pdf" }, savedAt)).toEqual(
      new Date("2027-06-11T12:00:00.000Z"),
    );
  });
});

describe("datos-registrales run against a fake Sistema Registral", () => {
  it("exports the own person's report without a picker and saves ARCA's bytes as they came", async () => {
    const { fake, saved, run, page } = await execute(
      { persons: [{ name: "PEREZ JUAN", cuit: OWN }] },
      OWN,
    );
    const result = await run;

    expect(fake.pickedPersons).toEqual([]);
    expect(fake.workingCuits).toEqual([OWN]);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      kind: "datos-registrales-pdf",
      fileName: `resumen_${OWN}_${today}.pdf`,
      mimeType: "application/pdf",
    });
    expect(fake.servedReports.length).toBeGreaterThan(0);
    expect(Buffer.from(saved[0]!.data).equals(Buffer.from(fakeReportPdf(OWN)))).toBe(true);
    expect(result).toEqual({
      targetCuit: OWN,
      file: {
        kind: "datos-registrales-pdf",
        path: `/x/resumen_${OWN}_${today}.pdf`,
        fileName: `resumen_${OWN}_${today}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: saved[0]!.data.byteLength,
      },
    });
    // Read-only: no trámite opened; the popup is closed.
    expect(fake.requested).not.toContain("ModificarDatosAction.do");
    expect(context.pages()).toEqual([page]);
  });

  it("exports a represented person's report through the picker", async () => {
    const { fake, saved, run } = await execute({ persons }, SUCESION);
    const result = await run;

    expect(fake.pickedPersons).toEqual([SUCESION]);
    expect(fake.workingCuits).toEqual([SUCESION]);
    expect(result.targetCuit).toBe(SUCESION);
    expect(saved.map((file) => file.fileName)).toEqual([`resumen_${SUCESION}_${today}.pdf`]);
    expect(Buffer.from(saved[0]!.data).equals(Buffer.from(fakeReportPdf(SUCESION)))).toBe(true);
  });

  it("fails with SERVICE_NOT_ENABLED and saves nothing when the person is not listed", async () => {
    const { fake, saved, run } = await execute({ persons }, OTHER);
    await expect(run).rejects.toMatchObject({
      code: "SERVICE_NOT_ENABLED",
      retryable: false,
      message: expect.stringMatching(/Sistema Registral/),
    });
    expect(fake.workingCuits).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("fails with WRONG_PERSON before exporting when the header names another person", async () => {
    const { fake, saved, run } = await execute({ persons, headerCuit: OWN }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(fake.workingCuits).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("fails with WRONG_PERSON and saves nothing when the PDF holds another CUIT", async () => {
    const { saved, run } = await execute({ persons, reportCuit: OWN }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(saved).toEqual([]);
  });

  it("fails with «ARCA no generó el reporte» when the export is not a PDF", async () => {
    const { saved, run } = await execute({ persons, exportResult: "not-pdf" }, SUCESION);
    await expect(run).rejects.toMatchObject({
      code: "UNEXPECTED_PAGE",
      message: expect.stringMatching(/ARCA no generó el reporte/),
    });
    expect(saved).toEqual([]);
  });

  it("fails with «ARCA no generó el reporte» when EXPORTAR opens no window", async () => {
    const { saved, run } = await execute({ persons, exportResult: "no-window" }, SUCESION);
    await expect(run).rejects.toMatchObject({
      code: "UNEXPECTED_PAGE",
      message: expect.stringMatching(/ARCA no generó el reporte/),
    });
    expect(saved).toEqual([]);
  });

  it("rejects another person's report that mentions the target when src names the other", async () => {
    const { saved, run } = await execute(
      { persons, srcCuit: OWN, reportCuits: [OWN, SUCESION] },
      SUCESION,
    );
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(saved).toEqual([]);
  });

  it("saves a report holding the target and another CUIT when src names the target", async () => {
    const { saved, run } = await execute({ persons, reportCuits: [SUCESION, OWN] }, SUCESION);
    await expect(run).resolves.toMatchObject({ targetCuit: SUCESION });
    expect(saved).toHaveLength(1);
  });

  it("fails with UNEXPECTED_PAGE, without fetching, when the window src is on another origin", async () => {
    const { fake, saved, run } = await execute({ persons, exportResult: "cross-origin" }, SUCESION);
    await expect(run).rejects.toMatchObject({
      code: "UNEXPECTED_PAGE",
      message: expect.stringMatching(/ARCA no generó el reporte/),
    });
    expect(fake.reportFetches).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("gives up on a PDF download that never answers", async () => {
    const { fake, saved, run } = await execute({ persons, exportResult: "hang" }, SUCESION);
    await expect(run).rejects.toMatchObject({
      code: "UNEXPECTED_PAGE",
      message: "ARCA no generó el reporte de datos registrales",
    });
    expect(fake.reportFetches).toHaveLength(1);
    expect(saved).toEqual([]);
  }, 15_000);

  it("stops promptly when the job is cancelled during a hung download", async () => {
    const controller = new AbortController();
    const { fake, saved, run } = await execute(
      { persons, exportResult: "hang" },
      SUCESION,
      controller.signal,
    );
    run.catch(() => undefined);
    await expect.poll(() => fake.reportFetches.length, { timeout: 2_500 }).toBeGreaterThan(0);
    const abortedAt = Date.now();
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    // Well before the 3 s fetch budget.
    expect(Date.now() - abortedAt).toBeLessThan(1_000);
    expect(saved).toEqual([]);
  }, 15_000);
});
