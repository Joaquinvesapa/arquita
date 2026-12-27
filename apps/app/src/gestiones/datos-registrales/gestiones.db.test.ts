import { randomUUID } from "node:crypto";

import { prisma } from "@arquita/db";
import { describe, expect, it, vi } from "vitest";

import * as gestiones from "@/lib/gestiones";
import { dbEnabled, gestionesDb, OTHER, OWN, period, REP_NO, REP_OK } from "@/test/gestiones-db";

import { readReport } from "./server.ts";

vi.mock("server-only", () => ({}));

describe.skipIf(!dbEnabled)("datos registrales (database)", () => {
  const { counts, ok, registralClient, userA, userB } = gestionesDb();

  /** The detail with the PDF of each job. */
  async function detailOf(userId: string, runId: string) {
    const run = await gestiones.getGestion(userId, runId);
    if (!run) return null;
    const jobs = run.jobs.map((job) => ({ ...job, report: readReport(job) }));
    return { ...run, jobs, files: jobs.filter((job) => job.report !== null).length };
  }

  const datos = (targets: { clientId: string; cuits: string[] }[], over = {}) => ({
    operation: "datos-registrales",
    targets,
    ...over,
  });

  it("launches one job per person holding Sistema registral, with no params", async () => {
    const a = await registralClient();
    const enqueue = ok();
    const result = await gestiones.launchGestion(
      userA,
      datos([{ clientId: a, cuits: [OWN, REP_OK] }]),
      enqueue,
    );
    expect(result).toMatchObject({ ok: true, jobs: 2, notQueued: 0 });
    if (!result.ok) throw new Error("unreachable");
    const stored = await prisma.operationRun.findUniqueOrThrow({
      where: { id: result.runId },
      include: { jobs: true },
    });
    expect(stored).toMatchObject({ operationType: "datos-registrales", params: {} });
    expect(stored.jobs.map((j) => j.targetCuit).sort()).toEqual([OWN, REP_OK].sort());
    for (const job of stored.jobs) {
      expect(enqueue).toHaveBeenCalledWith({ jobId: job.id, clientId: a });
    }
  });

  it("refuses persons without Sistema registral, params and foreign clients, writing nothing", async () => {
    const mine = await registralClient();
    const theirs = await registralClient(userB, "30712345671", "Otro");
    const before = await counts();
    const bad = "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.";
    const cases: [unknown, string][] = [
      [
        datos([{ clientId: mine, cuits: [OWN, REP_NO] }]),
        "Alguna de las personas elegidas no se puede usar para Datos registrales.",
      ],
      [
        datos([{ clientId: mine, cuits: [OTHER] }]),
        "Alguna de las personas elegidas no se puede usar para Datos registrales.",
      ],
      [
        datos([{ clientId: theirs, cuits: ["30712345671"] }]),
        "No encontramos alguno de los clientes elegidos.",
      ],
      [datos([{ clientId: mine, cuits: [OWN] }], { kinds: ["emitidos"] }), bad],
      [datos([{ clientId: mine, cuits: [OWN] }], period), bad],
      [datos([]), "Elegí al menos un cliente."],
      [{ operation: "datos-registrales" }, bad],
    ];
    for (const [raw, error] of cases) {
      const enqueue = ok();
      expect(await gestiones.launchGestion(userA, raw, enqueue)).toEqual({ ok: false, error });
      expect(enqueue).not.toHaveBeenCalled();
    }
    expect(await counts()).toEqual(before);
  });

  it("shows one PDF per job with its name, size and deletion date, and the failures' advice", async () => {
    const a = await registralClient(userA, OWN, "Carolina Rivas");
    const b = await registralClient(userA, "30712345671", "Lucía");
    const launch = await gestiones.launchGestion(
      userA,
      datos([
        { clientId: a, cuits: [OWN, REP_OK] },
        { clientId: b, cuits: ["30712345671", REP_OK] },
      ]),
      ok(),
    );
    if (!launch.ok) throw new Error("setup failed");
    const jobs = await prisma.operationJob.findMany({ where: { runId: launch.runId } });
    const jobOf = (clientId: string, cuit: string) =>
      jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
    const done = jobOf(a, OWN);
    await prisma.operationJob.update({
      where: { id: done.id },
      data: { status: "SUCCEEDED", result: { targetCuit: OWN } },
    });
    const pdf = await prisma.artifact.create({
      data: {
        jobId: done.id,
        kind: "datos-registrales-pdf",
        path: `${done.id}/${randomUUID()}.pdf`,
        fileName: `resumen_${OWN}_2026-12-10.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 41_984,
        deleteAfter: new Date("2027-06-11T15:00:00Z"),
      },
    });
    await prisma.operationJob.update({
      where: { id: jobOf(a, REP_OK).id },
      data: { status: "RUNNING", step: "OPERATION" },
    });
    await prisma.operationJob.update({
      where: { id: jobOf(b, "30712345671").id },
      data: {
        status: "FAILED",
        error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
        errorCode: "SERVICE_NOT_ENABLED",
      },
    });
    await prisma.operationJob.update({
      where: { id: jobOf(b, REP_OK).id },
      data: { status: "FAILED", error: "ARCA mostró otra persona", errorCode: "WRONG_PERSON" },
    });

    const detail = await detailOf(userA, launch.runId);

    expect(detail).toMatchObject({
      operationId: "datos-registrales",
      files: 1,
    });
    const view = (clientId: string, cuit: string) =>
      detail!.jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
    expect(view(a, OWN)).toMatchObject({
      phase: "done",
      report: {
        id: pdf.id,
        fileName: `resumen_${OWN}_2026-12-10.pdf`,
        sizeBytes: 41_984,
        deleteAfter: "2027-06-11",
      },
    });
    expect(view(a, REP_OK)).toMatchObject({ phase: "down", report: null });
    expect(view(b, "30712345671")).toMatchObject({
      phase: "fail",
      advice: "relations",
      retryable: false,
      report: null,
    });
    expect(view(b, REP_OK)).toMatchObject({ advice: null, retryable: false, report: null });
    expect(JSON.stringify(detail)).not.toContain(`${done.id}/`);
  });

  it("keeps the job of a deleted PDF with no download and no ZIP files", async () => {
    const a = await registralClient();
    const runRow = await prisma.operationRun.create({
      data: { userId: userA, operationType: "datos-registrales", params: {} },
    });
    await prisma.operationJob.create({
      data: {
        runId: runRow.id,
        clientId: a,
        targetCuit: OWN,
        status: "SUCCEEDED",
        filesDeletedAt: new Date(),
      },
    });
    const detail = await detailOf(userA, runRow.id);
    expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1 });
    expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
    expect(detail!.jobs[0]!.report).toBeNull();
  });

  it("lists the gestión with its label and no period", async () => {
    const a = await registralClient();
    await gestiones.launchGestion(userA, datos([{ clientId: a, cuits: [OWN] }]), ok());
    const [item] = await gestiones.listGestiones(userA);
    expect(item).toMatchObject({
      operationId: "datos-registrales",
      texts: { gets: null, period: null },
    });
  });
});
