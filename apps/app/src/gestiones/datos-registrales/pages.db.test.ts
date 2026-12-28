import { describe, expect, it } from "vitest";

import { gestionPages, pagesEnabled, type JobSeed } from "@/test/gestion-pages";

const done: JobSeed = {
  client: "ana",
  status: "SUCCEEDED",
  result: { targetCuit: "20284561237" },
  files: [
    {
      kind: "datos-registrales-pdf",
      fileName: "resumen_20284561237_2026-12-27.pdf",
      sizeBytes: 41_984,
    },
  ],
};

describe.skipIf(!pagesEnabled)("Datos registrales pages (database)", () => {
  const pages = gestionPages();

  it("shows its launcher and its card", async () => {
    expect(await pages.launcherPage("datos-registrales")).toMatchSnapshot("launcher");
    expect(await pages.catalogCard("datos-registrales")).toMatchSnapshot("card");
  });

  it("shows every state of a job in the detail, and the run in the lists", async () => {
    const run = await pages.seedRun({
      operation: "datos-registrales",
      jobs: [
        done,
        { client: "ana", person: "aromos", status: "RUNNING", step: "OPERATION" },
        { client: "bruno", status: "RUNNING", step: "LOGIN" },
        { client: "diego", status: "QUEUED", attempts: 1 },
        { client: "fabio", status: "QUEUED" },
        {
          client: "elsa",
          status: "FAILED",
          error: "ARCA no está respondiendo. Probá más tarde.",
          errorCode: "ARCA_UNAVAILABLE",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("detail");
    // Only the constancia has notices: here the filter means nothing.
    expect(await pages.detailPage(run, "aviso")).toBe(await pages.detailPage(run));
    expect(await pages.runningRow(run)).toMatchSnapshot("running");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("shows the failures and the deleted files once it finished", async () => {
    const run = await pages.seedRun({
      operation: "datos-registrales",
      jobs: [
        { ...done, files: [], filesDeleted: true },
        {
          client: "ana",
          person: "aromos",
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
        {
          client: "bruno",
          status: "FAILED",
          error: "ARCA mostró otra persona",
          errorCode: "WRONG_PERSON",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("all");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("estimates one person like the launcher does", async () => {
    const run = await pages.seedRun({
      operation: "datos-registrales",
      jobs: [{ client: "bruno" }],
    });
    expect(await pages.detailPage(run)).toContain("Queda 1 min aproximado\n");
  });

  it("says that only some files were deleted while others are still there", async () => {
    const deleted: JobSeed = { client: "fabio", status: "SUCCEEDED", filesDeleted: true };
    const seed = { operation: "datos-registrales", jobs: [deleted] };
    const all = await pages.detailPage(await pages.seedRun(seed));
    expect(all).toContain("Los archivos de esta gestión ya se eliminaron");
    const some = await pages.detailPage(
      await pages.seedRun({
        ...seed,
        jobs: [
          {
            client: "ana",
            status: "SUCCEEDED",
            result: {},
            files: [{ kind: "datos-registrales-pdf", fileName: "resumen.pdf" }],
          },
          deleted,
        ],
      }),
    );
    expect(some).toContain("Algunos archivos de esta gestión ya se eliminaron");
    expect(some).not.toContain("Los archivos de esta gestión");
  });
});
