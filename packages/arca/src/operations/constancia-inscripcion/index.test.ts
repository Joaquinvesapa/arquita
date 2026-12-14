import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { ArtifactInput, OperationContext } from "../../operation.ts";
import { deleteAfterFor } from "../../retention.ts";
import { OFFLINE_LAUNCH_OPTIONS } from "../../test/fake-arca.ts";
import {
  installFakeSistemaRegistral,
  takeEscapedSistemaRegistralRequests,
  type FakeSistemaRegralOptions,
} from "./fake-sistema-registral.ts";
import {
  constanciaInscripcion,
  createConstanciaInscripcion,
  printFooter,
  printHeader,
  CONSTANCIA_INSCRIPCION_OPERATION,
} from "./index.ts";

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

const operation = createConstanciaInscripcion({
  timeoutMs: 2_000,
  pauseBetweenSteps: async () => {},
});

async function execute(fakeOptions: FakeSistemaRegralOptions, target: string) {
  const fake = await installFakeSistemaRegistral(context, fakeOptions);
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
    signal: new AbortController().signal,
  };
  return { fake, saved, page, run: operation.run(operationContext, {}) };
}

const isPdf = (data: Uint8Array) => Buffer.from(data.subarray(0, 5)).toString() === "%PDF-";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
}).format(new Date());

describe("constancia-inscripcion operation definition", () => {
  it("is a public gestión without params", () => {
    expect(CONSTANCIA_INSCRIPCION_OPERATION).toBe("constancia-inscripcion");
    expect(constanciaInscripcion.id).toBe("constancia-inscripcion");
    expect(constanciaInscripcion.internal).toBeUndefined();
    expect(constanciaInscripcion.paramsSchema.safeParse({}).success).toBe(true);
  });
});

describe("constancia-inscripcion run against a fake Sistema Registral", () => {
  it("prints the direct constancia of a non-monotributista and parses it", async () => {
    const { fake, saved, run, page } = await execute({ persons }, SUCESION);
    const result = await run;

    expect(fake.pickedPersons).toEqual([SUCESION]);
    expect(fake.submittedTypes).toEqual([]);
    expect(result).toEqual({
      targetCuit: SUCESION,
      monotributista: false,
      documents: [
        {
          tipo: "inscripcion",
          validFrom: "2026-12-01",
          validUntil: "2026-12-31",
          verifier: "111111111111",
          issuedAt: "10:20:30",
          file: {
            kind: "constancia-inscripcion-pdf",
            path: `/x/constancia-inscripcion_${SUCESION}_${today}.pdf`,
            fileName: `constancia-inscripcion_${SUCESION}_${today}.pdf`,
            mimeType: "application/pdf",
            sizeBytes: saved[0]!.data.byteLength,
          },
        },
      ],
    });
    expect(saved).toHaveLength(1);
    expect(isPdf(saved[0]!.data)).toBe(true);
    // Read-only: no Sistema Registral page other than the constancia was opened.
    expect(fake.requested).not.toContain("ModificarDatosAction.do");
    expect(context.pages()).toEqual([page]);
  });

  it("saves each PDF with its vencimiento and a declared retention", async () => {
    const { saved, run } = await execute({ persons, monotributistas: [OWN] }, OWN);
    await run;

    expect(saved).toHaveLength(2);
    for (const file of saved) {
      expect(file.expiresOn).toBe("2026-12-31");
      expect(deleteAfterFor(constanciaInscripcion, file, new Date())).toEqual(
        new Date("2027-03-31T00:00:00.000Z"),
      );
    }
  });

  it("prints Inscripción then Opción - Monotributo for a monotributista", async () => {
    const { fake, saved, run } = await execute({ persons, monotributistas: [OWN] }, OWN);
    const result = await run;

    expect(result.monotributista).toBe(true);
    expect(fake.submittedTypes).toEqual(["1", "2"]);
    expect(saved.map((file) => [file.kind, file.fileName, file.mimeType])).toEqual([
      [
        "constancia-inscripcion-pdf",
        `constancia-inscripcion_${OWN}_${today}.pdf`,
        "application/pdf",
      ],
      [
        "constancia-opcion-monotributo-pdf",
        `constancia-opcion-monotributo_${OWN}_${today}.pdf`,
        "application/pdf",
      ],
    ]);
    expect(saved.every((file) => isPdf(file.data))).toBe(true);
    expect(result.documents.map((d) => [d.tipo, d.verifier, d.validUntil])).toEqual([
      ["inscripcion", "111111111111", "2026-12-31"],
      ["opcion-monotributo", "222222222222", "2026-12-31"],
    ]);
    expect(result.warnings).toBeUndefined();
  });

  it("prints only the Opción - Monotributo when ARCA shows it without the selector", async () => {
    const { fake, saved, run } = await execute({ persons, opcionDirect: [OWN] }, OWN);
    const result = await run;
    expect(fake.submittedTypes).toEqual([]);
    expect(saved.map((f) => [f.kind, f.fileName, f.mimeType, f.expiresOn])).toEqual([
      [
        "constancia-opcion-monotributo-pdf",
        `constancia-opcion-monotributo_${OWN}_${today}.pdf`,
        "application/pdf",
        "2026-12-31",
      ],
    ]);
    expect(isPdf(saved[0]!.data)).toBe(true);
    expect(result).toEqual({
      targetCuit: OWN,
      monotributista: true,
      documents: [
        {
          tipo: "opcion-monotributo",
          validFrom: "2026-12-01",
          validUntil: "2026-12-31",
          verifier: "222222222222",
          issuedAt: "10:20:30",
          file: expect.objectContaining({ kind: "constancia-opcion-monotributo-pdf" }),
        },
      ],
    });
  });

  it("saves the Opción without vigencia with a warning when ARCA shows it directly", async () => {
    const { saved, run } = await execute(
      { persons, opcionDirect: [OWN], withoutVerifier: ["opcion-monotributo"] },
      OWN,
    );
    const result = await run;
    expect(saved.map((f) => [f.kind, f.expiresOn])).toEqual([
      ["constancia-opcion-monotributo-pdf", null],
    ]);
    expect(result.monotributista).toBe(true);
    expect(result.warnings).toEqual([
      "No se pudo leer la vigencia o el verificador de la constancia de Opción - Monotributo: se guardó el PDF sin esos datos",
    ]);
  });

  it("fails with WRONG_PERSON and saves nothing on a direct Opción of another person", async () => {
    const { saved, run } = await execute(
      { persons, opcionDirect: [OWN], constanciaCuit: OTHER },
      OWN,
    );
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON" });
    expect(saved).toEqual([]);
  });

  it("fails with SERVICE_NOT_ENABLED and saves nothing when the person is not listed", async () => {
    const { saved, run } = await execute({ persons }, OTHER);
    await expect(run).rejects.toMatchObject({
      code: "SERVICE_NOT_ENABLED",
      retryable: false,
      message: expect.stringMatching(/Sistema Registral/),
    });
    expect(saved).toEqual([]);
  });

  it("fails without printing when the header names another person", async () => {
    const { fake, saved, run } = await execute({ persons, headerCuit: OWN }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON", retryable: false });
    expect(fake.requested).not.toContain("ConstanciaForwardAction.do");
    expect(saved).toEqual([]);
  });

  it("fails without saving when the printed constancia belongs to another CUIT", async () => {
    const { saved, run } = await execute({ persons, constanciaCuit: OWN }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "WRONG_PERSON" });
    expect(saved).toEqual([]);
  });

  it("fails with EXPORT_FORMAT_CHANGED and saves nothing when Inscripción has no verificador", async () => {
    const { saved, run } = await execute({ persons, withoutVerifier: ["inscripcion"] }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "EXPORT_FORMAT_CHANGED" });
    expect(saved).toEqual([]);
  });

  it("keeps the Opción PDF with nulls and a warning when it has no verificador", async () => {
    const { saved, run } = await execute(
      { persons, monotributistas: [OWN], withoutVerifier: ["opcion-monotributo"] },
      OWN,
    );
    const result = await run;
    expect(saved).toHaveLength(2);
    expect(result.documents[1]).toMatchObject({
      tipo: "opcion-monotributo",
      validFrom: null,
      validUntil: null,
      verifier: null,
      issuedAt: null,
    });
    expect(result.documents[0]?.verifier).toBe("111111111111");
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings?.[0]).toMatch(/Opción - Monotributo/);
  });

  it("goes straight to the index for a single person", async () => {
    const { fake, run } = await execute({ persons: [{ name: "PEREZ JUAN", cuit: OWN }] }, OWN);
    const result = await run;
    expect(fake.pickedPersons).toEqual([]);
    expect(result.documents).toHaveLength(1);
  });
});

describe("constancia-inscripcion printing (L15: the page's IMPRIMIR PANTALLA output)", () => {
  const mediaBox = (data: Uint8Array) =>
    /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(Buffer.from(data).toString("latin1"));

  it("prints through IMPRIMIR PANTALLA on a Letter page, like Chrome's print dialog", async () => {
    const { saved, run } = await execute({ persons }, SUCESION);
    await run;
    expect(saved).toHaveLength(1);
    const box = mediaBox(saved[0]!.data);
    expect(box?.slice(1).map(Number)).toEqual([612, 792]);
  });

  it("fails with UNEXPECTED_PAGE and saves nothing without the IMPRIMIR PANTALLA button", async () => {
    const { saved, run } = await execute({ persons, withoutPrintButton: true }, SUCESION);
    await expect(run).rejects.toMatchObject({ code: "UNEXPECTED_PAGE" });
    expect(saved).toEqual([]);
  });
});

describe("Chrome print header and footer (measured on IMPRIMIR PANTALLA PDFs)", () => {
  it("stamps the Buenos Aires short date and time, then the page title", () => {
    const header = printHeader(new Date("2026-12-04T13:13:00Z"));
    expect(header).toContain(">12/4/26, 10:13 AM</span>");
    expect(header).toContain('class="title"');
  });

  it("shows the Sistema Registral URL of the person and the page count", () => {
    const footer = printFooter("27160336922");
    expect(footer).toContain(
      "https://seti.afip.gob.ar/padron-puc-consulta-internet/ResponsiveIndexInternetAction.do?idPersona=27160336922",
    );
    expect(footer).toContain('<span class="pageNumber"></span>/<span class="totalPages"></span>');
  });
});
