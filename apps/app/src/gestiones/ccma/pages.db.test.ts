import { describe, expect, it } from "vitest";

import { gestionPages, pagesEnabled, type JobSeed } from "@/test/gestion-pages";

const params = { periodFrom: "2026-01", periodTo: "2026-12", outputs: ["xlsx", "pdf"] };

const file = (output: "xlsx" | "pdf", cuit: string, sizeBytes: number) => ({
  kind: `ccma-${output}`,
  fileName: `CCMA_${cuit}_2026-01_2026-12.${output}`,
  sizeBytes,
});

const done: JobSeed = {
  client: "ana",
  status: "SUCCEEDED",
  result: { calculationDate: "2026-12-27" },
  files: [file("pdf", "20284561237", 98_304), file("xlsx", "20284561237", 18_432)],
};

describe.skipIf(!pagesEnabled)("CCMA pages (database)", () => {
  const pages = gestionPages();

  it("shows its launcher and its card", async () => {
    expect(await pages.launcherPage("ccma")).toMatchSnapshot("launcher");
    expect(await pages.catalogCard("ccma")).toMatchSnapshot("card");
  });

  it("shows every state of a job in the detail, and the run in the lists", async () => {
    const run = await pages.seedRun({
      operation: "ccma",
      params,
      jobs: [
        done,
        { client: "ana", person: "aromos", status: "RUNNING", step: "OPERATION" },
        { client: "bruno", status: "RUNNING", step: "LOGIN" },
        { client: "carla", status: "QUEUED", attempts: 1 },
        { client: "diego", status: "QUEUED" },
        {
          client: "elsa",
          status: "FAILED",
          error: "ARCA no está respondiendo. Probá más tarde.",
          errorCode: "ARCA_UNAVAILABLE",
        },
        {
          client: "fabio",
          status: "FAILED",
          error: "ARCA no le muestra cuenta corriente.",
          errorCode: "NO_CCMA",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("detail");
    expect(await pages.runningRow(run)).toMatchSnapshot("running");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("separates the persons without CCMA from the failures once it finished", async () => {
    const run = await pages.seedRun({
      operation: "ccma",
      params: { ...params, periodTo: "2026-01", outputs: ["pdf"] },
      jobs: [
        { ...done, files: [file("pdf", "20284561237", 1_500_000)] },
        {
          client: "bruno",
          status: "SUCCEEDED",
          result: { calculationDate: "2026-12-26" },
          filesDeleted: true,
        },
        {
          client: "elsa",
          status: "FAILED",
          error: "ARCA rechazó el CUIT o la clave fiscal",
          errorCode: "INVALID_CREDENTIALS",
        },
        {
          client: "ana",
          person: "aromos",
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio CCMA en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
        {
          client: "fabio",
          status: "FAILED",
          error: "ARCA no le muestra cuenta corriente.",
          errorCode: "NO_CCMA",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("all");
    expect(await pages.detailPage(run, "fail")).toMatchSnapshot("failures");
    expect(await pages.detailPage(run, "sin-ccma")).toMatchSnapshot("without ccma");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("estimates one person like the launcher does", async () => {
    const run = await pages.seedRun({
      operation: "ccma",
      params,
      jobs: [{ client: "bruno" }],
    });
    expect(await pages.detailPage(run)).toContain("Queda 1 min aproximado\n");
  });

  it("says that only some files were deleted while others are still there", async () => {
    const deleted: JobSeed = { client: "fabio", status: "SUCCEEDED", filesDeleted: true };
    const seed = { operation: "ccma", params, jobs: [deleted] };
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
            files: [{ kind: "ccma-pdf", fileName: "CCMA.pdf" }],
          },
          deleted,
        ],
      }),
    );
    expect(some).toContain("Algunos archivos de esta gestión ya se eliminaron");
    expect(some).not.toContain("Los archivos de esta gestión");
  });
});
