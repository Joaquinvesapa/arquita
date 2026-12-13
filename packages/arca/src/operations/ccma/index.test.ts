import { strFromU8, unzipSync } from "fflate";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ArcaError } from "../../errors.ts";
import type { ArtifactInput, OperationContext } from "../../operation.ts";
import { getOperation } from "../../registry.ts";
import { deleteAfterFor } from "../../retention.ts";
import { OFFLINE_LAUNCH_OPTIONS } from "../../test/fake-arca.ts";
import {
  installFakeCcma,
  takeEscapedCcmaRequests,
  type FakeCcmaGroup,
  type FakeCcmaOptions,
} from "./fake-ccma.ts";
import { ccma, CCMA_OPERATION, createCcma, type CcmaParams } from "./index.ts";

// Synthetic CUITs and amounts only.
const OWN = "20111111112";
const REPRESENTED = "30222222224";
const OTHER = "23333333339";

const group = (period: string, impuesto = "020"): FakeCcmaGroup => ({
  period,
  impuesto,
  concepto: "019",
  movements: [
    { subconcepto: "019", description: "Obligacion Mensual Monot.", debe: "1,000.00" },
    { subconcepto: "019", description: "Pago Obligacion Mensual Monot.", haber: "1,000.00" },
  ],
  saldo: "0.00",
});
const groups = [group("12/2026"), group("12/2026", "021"), group("11/2026"), group("10/2026")];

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
  const escaped = takeEscapedCcmaRequests();
  if (escaped.length > 0) throw new Error(`Requests left the fake ARCA: ${escaped.join(", ")}`);
});

const operation = createCcma({ timeoutMs: 3_000, pauseBetweenSteps: async () => {} });
const params: CcmaParams = { periodFrom: "2026-01", periodTo: "2026-12", outputs: ["xlsx"] };
/** Over 12 períodos: ARCA shows «Mostrar N períodos» (`select#rango`). */
const longParams: CcmaParams = { ...params, periodFrom: "2025-01" };

async function execute(fakeOptions: FakeCcmaOptions, target: string, runParams = params) {
  const fake = await installFakeCcma(context, fakeOptions);
  const page = await context.newPage();
  const saved: ArtifactInput[] = [];
  const operationContext: OperationContext = {
    page,
    client: { id: "client-1", cuit: OWN, loginCuit: OWN, name: "PERSONA EJEMPLO" },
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
    signal: new AbortController().signal,
  };
  const run = operation.run(operationContext, runParams);
  run.catch(() => undefined);
  return { fake, saved, run };
}

const sheetOf = (file: ArtifactInput) =>
  strFromU8(unzipSync(file.data)["xl/worksheets/sheet1.xml"]!);
const isPdf = (data: Uint8Array) => Buffer.from(data.subarray(0, 5)).toString() === "%PDF-";

async function rejection(run: Promise<unknown>): Promise<ArcaError> {
  const error = await run.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ArcaError);
  return error as ArcaError;
}

describe("ccma operation definition", () => {
  it("is registered as a public gestión with retention for both kinds", () => {
    expect(CCMA_OPERATION).toBe("ccma");
    expect(getOperation("ccma")).toBe(ccma);
    expect(ccma.internal).toBeUndefined();
    const saved = new Date("2026-12-12T00:00:00.000Z");
    for (const kind of ["ccma-xlsx", "ccma-pdf"]) {
      expect(deleteAfterFor(ccma, { kind }, saved)).toEqual(new Date("2027-06-13T00:00:00.000Z"));
    }
  });
});

describe("ccma run against a fake CCMA", () => {
  it("selects the target person by CUIT, never by position", async () => {
    const { fake, run } = await execute({ persons: [OWN, REPRESENTED], groups }, REPRESENTED);
    const result = await run;
    expect(fake.selected).toEqual([REPRESENTED]);
    expect(result.targetCuit).toBe(REPRESENTED);
  });

  it("fails as «Sin CCMA» when the CUIT is not in the picker, before any calculation", async () => {
    const { fake, saved, run } = await execute({ persons: [OWN], groups }, OTHER);
    const error = await rejection(run);
    expect(error.code).toBe("NO_CCMA");
    expect(error.retryable).toBe(false);
    expect(error.message).toBe(
      "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo.",
    );
    expect(fake.selected).toEqual([]);
    expect(fake.calculations).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("stops with WRONG_PERSON when the header shows another CUIT", async () => {
    const { fake, saved, run } = await execute(
      { persons: [OWN, REPRESENTED], groups, headerCuit: OTHER },
      REPRESENTED,
    );
    const error = await rejection(run);
    expect(error.code).toBe("WRONG_PERSON");
    expect(fake.calculations).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("calculates the period in MM/AAAA, keeps ARCA's fecha de cálculo and shows 48 períodos", async () => {
    const { fake, run } = await execute({ persons: [OWN], groups }, OWN, longParams);
    const result = await run;
    expect(fake.calculations).toEqual([
      { perdesde2: "01/2025", perhasta2: "12/2026", feccalculo: fake.defaultCalculationDate },
    ]);
    expect(fake.tableRequests[0]).toEqual({ direction: "rango", rango: "48" });
    expect(result.calculationDate).toBe(
      fake.defaultCalculationDate.split("/").toReversed().join("-"),
    );
    expect(result.rows).toBe(4);
    expect(fake.forbidden).toEqual([]);
  });

  it("pages older períodos with #mas0 until there are none and keeps every row", async () => {
    const { fake, saved, run } = await execute(
      { persons: [OWN], groups, pageSize: 1 },
      OWN,
      longParams,
    );
    const result = await run;
    expect(fake.tableRequests).toEqual([
      { direction: "rango", rango: "48" },
      { direction: "mas", rango: "48" },
      { direction: "mas", rango: "48" },
    ]);
    expect(result.rows).toBe(4);
    const sheet = sheetOf(saved[0]!);
    expect(sheet).toContain('<autoFilter ref="A3:F7"/>');
    expect([...sheet.matchAll(/<c r="A\d+"[^>]*><is><t>(\d\d\/\d{4})</g)].map((m) => m[1])).toEqual(
      ["12/2026", "12/2026", "11/2026", "10/2026"],
    );
  });

  for (const periodFrom of ["2026-01", "2026-02"]) {
    it(`reads a range of up to 12 períodos (${periodFrom}) where ARCA shows no «Mostrar N períodos»`, async () => {
      const { fake, saved, run } = await execute({ persons: [OWN], groups }, OWN, {
        ...params,
        periodFrom,
      });
      const result = await run;
      expect(fake.tableRequests).toEqual([]);
      expect(result.rows).toBe(4);
      expect(
        [...sheetOf(saved[0]!).matchAll(/<c r="A\d+"[^>]*><is><t>(\d\d\/\d{4})</g)].map(
          (m) => m[1],
        ),
      ).toEqual(["12/2026", "12/2026", "11/2026", "10/2026"]);
    });
  }

  it("does not reopen P02 when «Elegir CUIT» lands on the recálculo form", async () => {
    const { fake, run } = await execute({ persons: [OWN], groups, landOnP02: true }, OWN);
    const result = await run;
    expect(fake.p02Requests).toBe(1);
    expect(fake.calculations).toHaveLength(1);
    expect(result.rows).toBe(4);
  });

  it("opens P02 from the CCMA home once", async () => {
    const { fake, run } = await execute({ persons: [OWN], groups }, OWN);
    await run;
    expect(fake.p02Requests).toBe(1);
  });

  it("fails with ARCA's alert text when the calculation is rejected, without retrying", async () => {
    const alert = "Atención: El Período Desde es inválido.";
    const { fake, saved, run } = await execute({ persons: [OWN], groups, alert }, OWN);
    const error = await rejection(run);
    expect(error.code).toBe("INVALID_PARAMS");
    expect(error.message).toBe(`ARCA rechazó el cálculo de deuda: ${alert}`);
    expect(fake.calculations).toEqual([]);
    expect(fake.calculateClicks).toBe(1);
    expect(saved).toEqual([]);
  });

  it("saves only the Excel when outputs is xlsx", async () => {
    const { saved, run } = await execute({ persons: [OWN], groups }, OWN);
    const result = await run;
    expect(saved.map(({ kind, fileName, mimeType }) => ({ kind, fileName, mimeType }))).toEqual([
      {
        kind: "ccma-xlsx",
        fileName: `CCMA_${OWN}_2026-01_2026-12.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ]);
    expect(result.files.xlsx?.fileName).toBe(`CCMA_${OWN}_2026-01_2026-12.xlsx`);
    expect(result.files.pdf).toBeUndefined();
  });

  it("saves only ARCA's printed page when outputs is pdf", async () => {
    const { saved, fake, run } = await execute({ persons: [OWN], groups }, OWN, {
      ...params,
      outputs: ["pdf"],
    });
    const result = await run;
    expect(saved.map(({ kind, fileName, mimeType }) => ({ kind, fileName, mimeType }))).toEqual([
      {
        kind: "ccma-pdf",
        fileName: `CCMA_${OWN}_2026-01_2026-12.pdf`,
        mimeType: "application/pdf",
      },
    ]);
    expect(isPdf(saved[0]!.data)).toBe(true);
    expect(result.files.xlsx).toBeUndefined();
    expect(fake.printRequests).toBe(0);
  });

  it("saves both files when outputs has both", async () => {
    const { saved, run } = await execute({ persons: [OWN], groups }, OWN, {
      ...params,
      outputs: ["pdf", "xlsx"],
    });
    await run;
    expect(saved.map((file) => file.fileName).toSorted()).toEqual([
      `CCMA_${OWN}_2026-01_2026-12.pdf`,
      `CCMA_${OWN}_2026-01_2026-12.xlsx`,
    ]);
  });

  it("produces a valid Excel for an empty period", async () => {
    const { saved, run } = await execute({ persons: [OWN], groups: [] }, OWN);
    const result = await run;
    expect(result.rows).toBe(0);
    const sheet = sheetOf(saved[0]!);
    expect(sheet).toContain('<autoFilter ref="A3:D3"/>');
    expect(sheet).toContain(">Saldo</t>");
  });
});
