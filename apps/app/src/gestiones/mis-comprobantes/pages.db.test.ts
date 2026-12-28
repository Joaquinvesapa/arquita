import { describe, expect, it } from "vitest";

import { gestionPages, pagesEnabled, type JobSeed } from "@/test/gestion-pages";

const params = { kinds: ["emitidos", "recibidos"], dateFrom: "2026-11-01", dateTo: "2026-11-30" };

const file = (kind: "emitidos" | "recibidos", type: "csv" | "xlsx") => ({
  kind: `mis-comprobantes-${kind}-${type}`,
  fileName: `${kind}.${type}`,
});

const done: JobSeed = {
  client: "ana",
  status: "SUCCEEDED",
  result: { kinds: { emitidos: { count: 42 }, recibidos: { count: 0 } } },
  files: [file("emitidos", "csv"), file("emitidos", "xlsx")],
};

describe.skipIf(!pagesEnabled)("Mis Comprobantes pages (database)", () => {
  const pages = gestionPages();

  it("shows its launcher and its card", async () => {
    expect(await pages.launcherPage("mis-comprobantes")).toMatchSnapshot("launcher");
    expect(await pages.catalogCard("mis-comprobantes")).toMatchSnapshot("card");
  });

  it("shows every state of a job in the detail, and the run in the lists", async () => {
    const run = await pages.seedRun({
      operation: "mis-comprobantes",
      params,
      jobs: [
        done,
        {
          client: "ana",
          person: "aromos",
          status: "SUCCEEDED",
          result: { kinds: { emitidos: { count: 7, warning: "EXPORT_FORMAT_CHANGED" } } },
          files: [file("emitidos", "csv"), file("recibidos", "csv"), file("recibidos", "xlsx")],
        },
        { client: "bruno", status: "RUNNING", step: "OPERATION" },
        { client: "carla", status: "RUNNING", step: "LOGIN" },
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
    expect(await pages.detailPage(run, "down")).toMatchSnapshot("working");
    expect(await pages.runningRow(run)).toMatchSnapshot("running");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("shows the failures and the deleted files once it finished", async () => {
    const run = await pages.seedRun({
      operation: "mis-comprobantes",
      params: { ...params, kinds: ["recibidos"] },
      jobs: [
        { client: "ana", status: "SUCCEEDED", result: { kinds: {} }, filesDeleted: true },
        {
          client: "elsa",
          status: "FAILED",
          error: "ARCA rechazó el CUIT o la clave fiscal",
          errorCode: "INVALID_CREDENTIALS",
        },
        {
          client: "bruno",
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
        {
          client: "ana",
          person: "aromos",
          status: "FAILED",
          error: "El navegador se cerró inesperadamente",
          errorCode: "BROWSER_CRASHED",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("all");
    expect(await pages.detailPage(run, "fail")).toMatchSnapshot("failures");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("sends a person without the service to the relations, like the other gestiones", async () => {
    const run = await pages.seedRun({
      operation: "mis-comprobantes",
      params,
      jobs: [
        {
          client: "bruno",
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
      ],
    });
    const detail = await pages.detailPage(run);
    expect(detail).toContain("[Ir a las relaciones](/clientes/bruno)");
    expect(detail).toContain("1 no se reintenta: corregí su clave o sus relaciones.");
  });

  it("says that only some files were deleted while others are still there", async () => {
    const deleted: JobSeed = { client: "fabio", status: "SUCCEEDED", filesDeleted: true };
    const seed = { operation: "mis-comprobantes", params, jobs: [deleted] };
    const all = await pages.detailPage(await pages.seedRun(seed));
    expect(all).toContain("Los archivos de esta gestión ya se eliminaron");
    const some = await pages.detailPage(
      await pages.seedRun({
        ...seed,
        jobs: [
          {
            client: "ana",
            status: "SUCCEEDED",
            result: { kinds: { emitidos: { count: 1 } } },
            files: [{ kind: "mis-comprobantes-emitidos-csv", fileName: "emitidos.csv" }],
          },
          deleted,
        ],
      }),
    );
    expect(some).toContain("Algunos archivos de esta gestión ya se eliminaron");
    expect(some).not.toContain("Los archivos de esta gestión");
  });
});
