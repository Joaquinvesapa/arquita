import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ArcaError } from "../../errors.ts";
import type { ArtifactInput, OperationContext } from "../../operation.ts";
import { deleteAfterFor } from "../../retention.ts";
import { OFFLINE_LAUNCH_OPTIONS } from "../../test/fake-arca.ts";
import { V1_HEADERS } from "./csv.ts";
import {
  installFakeMisComprobantes,
  takeEscapedMisComprobantesRequests,
  type FakeMisComprobantesOptions,
} from "./fake-mis-comprobantes.ts";
import { createMisComprobantes, misComprobantes } from "./index.ts";

const OWN = "20111111112";
const FIDEICOMISO = "30222222224";
const SUCESION = "23333333339";
const persons = [
  { name: "PEREZ JUAN", cuit: OWN },
  { name: "PEREZ JUAN", cuit: OWN },
  { name: "FIDEICOMISO TEST", cuit: FIDEICOMISO },
  { name: "SUCESION TEST", cuit: SUCESION },
];
const params = {
  kinds: ["emitidos", "recibidos"] as ("emitidos" | "recibidos")[],
  dateFrom: "2026-11-01",
  dateTo: "2026-11-30",
};

let browser: Browser;
let context: BrowserContext;
const logs: string[] = [];
beforeAll(async () => {
  browser = await chromium.launch(OFFLINE_LAUNCH_OPTIONS);
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  context = await browser.newContext();
  logs.length = 0;
});
afterEach(async () => {
  await context.close();
  const escaped = takeEscapedMisComprobantesRequests();
  if (escaped.length > 0) throw new Error(`Requests left the fake ARCA: ${escaped.join(", ")}`);
});

const operation = createMisComprobantes({ timeoutMs: 2_000, pauseBetweenSteps: async () => {} });

async function execute(
  fakeOptions: FakeMisComprobantesOptions,
  target: string,
  runParams = params,
) {
  const fake = await installFakeMisComprobantes(context, fakeOptions);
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
    log: (message) => logs.push(message),
    signal: new AbortController().signal,
  };
  const run = operation.run(operationContext, runParams);
  return { fake, saved, run, page };
}

describe("mis-comprobantes operation definition", () => {
  it("is the public gestión with a Spanish label and the params schema", () => {
    expect(misComprobantes.id).toBe("mis-comprobantes");
    expect(misComprobantes.label).toBe("Descargar Mis Comprobantes");
    expect(misComprobantes.internal).toBeUndefined();
    expect(misComprobantes.description).toMatch(/comprobantes/i);
    expect(
      misComprobantes.paramsSchema.safeParse({
        ...params,
        dateFrom: "2020-01-01",
        dateTo: "2020-01-31",
      }).success,
    ).toBe(true);
  });
});

describe("mis-comprobantes run against a fake ARCA", () => {
  it("saves only artifact kinds with a declared retention, 183 days after the download", async () => {
    const { saved, run } = await execute({ persons }, FIDEICOMISO);
    await run;

    expect(saved).toHaveLength(4);
    const savedAt = new Date("2026-12-04T10:00:00.000Z");
    for (const file of saved) {
      expect(deleteAfterFor(misComprobantes, file, savedAt)).toEqual(
        new Date("2027-06-05T10:00:00.000Z"),
      );
    }
  });

  it("picks the person by CUIT, checks the header and downloads both kinds", async () => {
    const { fake, saved, run, page } = await execute({ persons }, FIDEICOMISO);
    const result = await run;

    // The card is matched by CUIT; the positional index is whatever ARCA uses.
    expect(fake.pickedIndexes).toEqual([2]);
    expect(fake.queries).toEqual([
      { kind: "E", range: "01/11/2026 - 30/11/2026" },
      { kind: "R", range: "01/11/2026 - 30/11/2026" },
    ]);
    expect(fake.csvDownloads).toBe(2);
    expect(result.targetCuit).toBe(FIDEICOMISO);
    expect(result.parserVersion).toBe("v2");
    expect(result.kinds.emitidos?.count).toBe(1);
    expect(result.kinds.recibidos?.count).toBe(1);

    expect(saved.map((file) => [file.kind, file.fileName, file.mimeType])).toEqual([
      [
        "mis-comprobantes-emitidos-csv",
        `mis-comprobantes_${FIDEICOMISO}_emitidos_2026-11-01_2026-11-30.csv`,
        "text/csv",
      ],
      [
        "mis-comprobantes-emitidos-xlsx",
        `mis-comprobantes_${FIDEICOMISO}_emitidos_2026-11-01_2026-11-30.xlsx`,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
      [
        "mis-comprobantes-recibidos-csv",
        `mis-comprobantes_${FIDEICOMISO}_recibidos_2026-11-01_2026-11-30.csv`,
        "text/csv",
      ],
      [
        "mis-comprobantes-recibidos-xlsx",
        `mis-comprobantes_${FIDEICOMISO}_recibidos_2026-11-01_2026-11-30.xlsx`,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
    ]);
    expect(result.kinds.recibidos?.csvFile?.fileName).toBe(saved[2]?.fileName);
    expect(result.kinds.recibidos?.xlsxFile?.fileName).toBe(saved[3]?.fileName);

    // The CSV is ARCA's file, unzipped; the xlsx is ours, with the title row.
    const csv = strFromU8(saved[2]!.data);
    expect(csv.startsWith(`"${V1_HEADERS[0]}"`)).toBe(true);
    expect(csv).toContain("14406,12");
    const sheet = strFromU8(unzipSync(saved[3]!.data)["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain(`<t>Mis Comprobantes Recibidos - CUIT ${FIDEICOMISO}</t>`);
    expect(sheet).toContain('<c r="AD4" s="64"><v>14406.12</v></c>');
    expect(sheet).toContain('<c r="AD1" s="64"><f>SUM(AD4:AD4)</f><v>14406.12</v></c>');
    // No page descriptions in this fake: ARCA's codes stay as ARCA gives them.
    expect(sheet).toContain('<c r="B4" s="65"><v>18</v></c>');
    expect(sheet).toContain('<c r="G4" s="65"><v>80</v></c>');
    expect(sheet).not.toMatch(/<t>(18 - |CUIT)/);
    expect(logs).toContain("descriptions: 0 from page, 2 code only");

    // Only the main page is left: the service popup was closed.
    expect(context.pages()).toEqual([page]);
  });

  it("uses ARCA's own descriptions from the page when it exposes them", async () => {
    const { saved, run } = await execute(
      {
        persons,
        descriptions: {
          tipoComprobante: { "1": "1 - Factura A (ARCA)", "18": "Liquidación (ARCA)" },
          tipoDoc: { "80": "CUIT (ARCA)" },
        },
      },
      FIDEICOMISO,
    );
    await run;
    const emitidos = strFromU8(unzipSync(saved[1]!.data)["xl/worksheets/sheet1.xml"]!);
    const recibidos = strFromU8(unzipSync(saved[3]!.data)["xl/worksheets/sheet1.xml"]!);
    expect(emitidos).toContain("<t>1 - Factura A (ARCA)</t>");
    expect(recibidos).toContain("<t>18 - Liquidación (ARCA)</t>");
    expect(recibidos).toContain("<t>CUIT (ARCA)</t>");
    expect(logs).toContain("descriptions: 2 from page, 0 code only");
  });

  it("goes straight to the index for a single person and honors the chosen kinds", async () => {
    const { fake, saved, run } = await execute(
      { persons: [{ name: "PEREZ JUAN", cuit: OWN }] },
      OWN,
      { ...params, kinds: ["recibidos"] },
    );
    const result = await run;
    expect(fake.pickedIndexes).toEqual([]);
    expect(Object.keys(result.kinds)).toEqual(["recibidos"]);
    expect(saved).toHaveLength(2);
    expect(fake.queries.map((query) => query.kind)).toEqual(["R"]);
  });

  it("picks the own person's first card when the picker lists it twice", async () => {
    const { fake, run } = await execute({ persons }, OWN, { ...params, kinds: ["emitidos"] });
    await run;
    expect(fake.pickedIndexes).toEqual([0]);
  });

  it("fails without downloading when the header names another person", async () => {
    const { fake, saved, run } = await execute({ persons, headerCuit: SUCESION }, FIDEICOMISO);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(fake.queries).toEqual([]);
    expect(fake.csvDownloads).toBe(0);
    expect(saved).toEqual([]);
  });

  it("fails without downloading when #cuitConsultada names another person", async () => {
    const { fake, saved, run } = await execute({ persons, optionCuit: SUCESION }, FIDEICOMISO);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(fake.queries).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("fails when ARCA does not list the target person", async () => {
    const { fake, saved, run } = await execute({ persons }, "27999999994");
    await expect(run).rejects.toMatchObject({
      code: "PERSON_NOT_AVAILABLE",
      message: "ARCA no lista a esta persona para Mis Comprobantes",
      retryable: false,
    });
    expect(fake.pickedIndexes).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("fails when the client lacks the Mis Comprobantes service", async () => {
    const { saved, run, page } = await execute({ persons, services: ["adminrel"] }, OWN);
    await expect(run).rejects.toMatchObject({
      code: "SERVICE_NOT_ENABLED",
      message: "El cliente no tiene habilitado el servicio Mis Comprobantes en ARCA",
      retryable: false,
    });
    expect(saved).toEqual([]);
    expect(context.pages()).toEqual([page]);
  });

  it("waits for the delayed services list and proceeds", async () => {
    const { run } = await execute({ persons }, OWN);
    await expect(run).resolves.toMatchObject({ targetCuit: OWN });
  });

  it("fails with UNEXPECTED_PAGE when the list never renders (header logo is not a service)", async () => {
    const { saved, run, page } = await execute({ persons, noServiceList: true }, OWN);
    await expect(run).rejects.toMatchObject({
      code: "UNEXPECTED_PAGE",
      message: "ARCA no mostró la lista de servicios",
    });
    expect(saved).toEqual([]);
    expect(context.pages()).toEqual([page]);
  });

  it("returns count 0 for zero results without downloading or failing", async () => {
    const { fake, saved, run } = await execute(
      {
        persons,
        results: { emitidos: [], recibidos: [{ date: "2026-11-07", type: 18, amount: "1,00" }] },
      },
      FIDEICOMISO,
    );
    const result = await run;
    expect(result.kinds.emitidos).toEqual({ count: 0, csvFile: null, xlsxFile: null });
    expect(result.kinds.recibidos?.count).toBe(1);
    expect(fake.csvDownloads).toBe(1);
    expect(saved).toHaveLength(2);
  });

  it("saves ARCA's CSV, skips the xlsx and warns when the layout cannot be parsed", async () => {
    const csv =
      '"Fecha de Emisión";"Tipo de Comprobante";"Punto de Venta";"Número Desde"\r\n2026-11-06;1;1;1\r\n';
    const { saved, run } = await execute({ persons, csvOverride: csv }, FIDEICOMISO);
    const result = await run;
    expect(result.kinds.emitidos).toMatchObject({
      count: null,
      xlsxFile: null,
      warning: "EXPORT_FORMAT_CHANGED",
    });
    expect(result.kinds.emitidos?.csvFile?.fileName).toBe(
      `mis-comprobantes_${FIDEICOMISO}_emitidos_2026-11-01_2026-11-30.csv`,
    );
    expect(result.kinds.recibidos?.warning).toBe("EXPORT_FORMAT_CHANGED");
    expect(saved.map((a) => a.kind)).toEqual([
      "mis-comprobantes-emitidos-csv",
      "mis-comprobantes-recibidos-csv",
    ]);
    expect(strFromU8(saved[0]!.data)).toBe(csv);
    // Only the fixed header labels are logged, never cell values.
    const text = logs.join("\n");
    expect(text).toContain(
      "fecha de emision | tipo de comprobante | punto de venta | numero desde",
    );
    expect(text).not.toContain("2026-11-06");
  });

  it("serves emitidos with the receptor layout and parses it", async () => {
    const { saved, run } = await execute({ persons }, FIDEICOMISO);
    const result = await run;
    expect(result.kinds.emitidos?.layout).toBe("emitidos");
    expect(result.kinds.recibidos?.layout).toBe("recibidos");
    expect(result.kinds.emitidos?.warning).toBeUndefined();
    const csv = strFromU8(saved[0]!.data);
    expect(csv).toContain("Denominación Receptor");
    expect(csv).not.toContain("Denominación Emisor");
    expect(result.parserVersion).toBe("v2");
  });

  it("fails when the ZIP has no CSV", async () => {
    // The fake serves a CSV; a ZIP without one is covered through the unzip helper.
    const { extractCsv } = await import("./index.ts");
    expect(() => extractCsv(zipSync({ "a.txt": strToU8("x") }))).toThrow(ArcaError);
  });

  it("never logs CUITs, names, amounts or page text", async () => {
    const { run } = await execute({ persons }, FIDEICOMISO);
    await run;
    const text = logs.join("\n");
    expect(logs.length).toBeGreaterThan(0);
    for (const secret of [OWN, FIDEICOMISO, "FIDEICOMISO", "PEREZ", "14406"]) {
      expect(text).not.toContain(secret);
    }
  });
});
