import { describe, expect, it } from "vitest";

import { gestionPages, pagesEnabled, type JobSeed } from "@/test/gestion-pages";

const INSCRIPCION = { kind: "constancia-inscripcion-pdf", fileName: "inscripcion.pdf" };
const OPCION = { kind: "constancia-opcion-monotributo-pdf", fileName: "opcion.pdf" };

/** Two PDFs of a monotributista that the client's file does not mark as such. */
const unmarked: JobSeed = {
  client: "bruno",
  status: "SUCCEEDED",
  result: { monotributista: true },
  files: [INSCRIPCION, OPCION],
  certificates: [
    {
      kind: "INSCRIPCION",
      validUntil: "2027-01-26",
      verifier: "295048117336",
      monotributista: true,
    },
    {
      kind: "OPCION_MONOTRIBUTO",
      validUntil: null,
      verifier: null,
      monotributista: true,
    },
  ],
};

/** Marked as monotributista, but ARCA does not show it. */
const marked: JobSeed = {
  client: "ana",
  status: "SUCCEEDED",
  result: { monotributista: false },
  files: [INSCRIPCION],
  certificates: [
    {
      kind: "INSCRIPCION",
      validUntil: "2027-01-02",
      verifier: "658102934475",
      monotributista: false,
    },
  ],
};

describe.skipIf(!pagesEnabled)("Constancia de inscripción pages (database)", () => {
  const pages = gestionPages();

  it("shows its launcher and its card", async () => {
    expect(await pages.launcherPage("constancia-inscripcion")).toMatchSnapshot("launcher");
    expect(await pages.catalogCard("constancia-inscripcion")).toMatchSnapshot("card");
  });

  it("shows every state of a job in the detail, and the run in the lists", async () => {
    const run = await pages.seedRun({
      operation: "constancia-inscripcion",
      jobs: [
        unmarked,
        marked,
        { client: "ana", person: "aromos", status: "RUNNING", step: "OPERATION" },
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
    expect(await pages.detailPage(run, "aviso")).toMatchSnapshot("notices");
    expect(await pages.runningRow(run)).toMatchSnapshot("running");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
    // The launcher now knows each person's latest constancia.
    expect(await pages.launcherPage("constancia-inscripcion")).toMatchSnapshot(
      "launcher with constancias",
    );
  });

  it("shows only the jobs with a notice after choosing «Con aviso»", async () => {
    const run = await pages.seedRun({
      operation: "constancia-inscripcion",
      jobs: [unmarked, { client: "fabio", status: "QUEUED" }],
    });
    const estado = /Con aviso 1\]\(\S+\?estado=(\S+)\)/.exec(await pages.detailPage(run))?.[1];
    const chosen = await pages.detailPage(run, estado);
    expect(chosen).toContain("[{aria-current=true} Con aviso 1]");
    expect(chosen).toContain("Bruno Díaz");
    expect(chosen).not.toContain("Fabio Sin Leer");
  });

  it("shows the failures and the deleted files once it finished", async () => {
    const run = await pages.seedRun({
      operation: "constancia-inscripcion",
      jobs: [
        { ...unmarked, files: [], filesDeleted: true },
        {
          client: "ana",
          person: "aromos",
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
      ],
    });
    expect(await pages.detailPage(run)).toMatchSnapshot("all");
    expect(await pages.historyRow(run)).toMatchSnapshot("history");
  });

  it("estimates one person like the launcher does", async () => {
    const run = await pages.seedRun({
      operation: "constancia-inscripcion",
      jobs: [{ client: "bruno" }],
    });
    expect(await pages.detailPage(run)).toContain("Quedan 1 min a 2 min aproximados\n");
  });

  it("says that only some files were deleted while others are still there", async () => {
    const deleted: JobSeed = { client: "fabio", status: "SUCCEEDED", filesDeleted: true };
    const seed = { operation: "constancia-inscripcion", jobs: [deleted] };
    const all = await pages.detailPage(await pages.seedRun(seed));
    expect(all).toContain("Los PDF de esta gestión ya se eliminaron");
    const some = await pages.detailPage(
      await pages.seedRun({ ...seed, jobs: [unmarked, deleted] }),
    );
    expect(some).toContain("Algunos PDF de esta gestión ya se eliminaron");
    expect(some).not.toContain("Los PDF de esta gestión");
  });
});
