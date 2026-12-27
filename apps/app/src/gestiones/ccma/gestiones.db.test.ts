import { randomUUID } from "node:crypto";

import { ccmaMonthCount } from "@arquita/arca/operations/ccma";
import { prisma } from "@arquita/db";
import { describe, expect, it, vi } from "vitest";

import * as gestiones from "@/lib/gestiones";
import { dbEnabled, gestionesDb, isoDaysAgo, OWN, REP_NO, SERVICE } from "@/test/gestiones-db";

import { ccmaJobState } from "./run.ts";
import { readCalculationDates, readFiles, readParams } from "./server.ts";

vi.mock("server-only", () => ({}));

describe.skipIf(!dbEnabled)("ccma (database)", () => {
  const { counts, newClient, ok, userA, userB } = gestionesDb();

  /** The detail with what CCMA reads from it. */
  async function detailOf(userId: string, runId: string) {
    const run = await gestiones.getGestion(userId, runId);
    if (!run) return null;
    const jobs = run.jobs.map((job) => ({
      ...job,
      noCcma: ccmaJobState(job) === "no-ccma",
      ccmaFiles: readFiles(job),
    }));
    const params = readParams(run.params)!;
    return {
      ...run,
      jobs,
      files: jobs.flatMap((job) => job.ccmaFiles).length,
      ccma: {
        ...params,
        months: ccmaMonthCount(params),
        calculationDates: readCalculationDates(run.jobs),
      },
    };
  }

  const CCMA_SERVICE = "CCMA - CUENTA CORRIENTE DE CONTRIBUYENTES MONOTRIBUTISTAS Y AUTONOMOS";
  const REP_CCMA = "30716455011";
  /** "YYYY-MM" of the month `back` months before the current one in Buenos Aires. */
  function monthBack(back: number): string {
    const [y, m] = isoDaysAgo(0).split("-").map(Number) as [number, number];
    const index = y * 12 + (m - 1) - back;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  }
  const ccma = (targets: { clientId: string; cuits: string[] }[], over = {}) => ({
    operation: "ccma",
    periodFrom: monthBack(11),
    periodTo: monthBack(0),
    outputs: ["xlsx", "pdf"],
    targets,
    ...over,
  });

  async function ccmaClient(userId = userA, cuit = OWN, name = "Cliente") {
    const id = await newClient(userId, cuit, name);
    await prisma.client.update({
      where: { id },
      data: { hasRelations: true, relationsSyncedAt: new Date() },
    });
    await prisma.clientRepresentee.createMany({
      data: [
        { clientId: id, cuit: REP_CCMA, name: "Taller Ejemplo SRL", services: [CCMA_SERVICE] },
        { clientId: id, cuit: REP_NO, name: "Sucesión Ejemplo", services: [SERVICE] },
      ],
    });
    return id;
  }

  it("launches one job per person with CCMA and stores the validated params", async () => {
    const a = await ccmaClient();
    const enqueue = ok();
    const result = await gestiones.launchGestion(
      userA,
      ccma([{ clientId: a, cuits: [OWN, REP_CCMA] }], { outputs: ["pdf"] }),
      enqueue,
    );
    expect(result).toMatchObject({ ok: true, jobs: 2, notQueued: 0 });
    if (!result.ok) throw new Error("unreachable");
    const stored = await prisma.operationRun.findUniqueOrThrow({
      where: { id: result.runId },
      include: { jobs: true },
    });
    expect(stored).toMatchObject({
      userId: userA,
      operationType: "ccma",
      params: { periodFrom: monthBack(11), periodTo: monthBack(0), outputs: ["pdf"] },
    });
    expect(stored.jobs.map((j) => j.targetCuit).sort()).toEqual([OWN, REP_CCMA].sort());
    for (const job of stored.jobs) {
      expect(enqueue).toHaveBeenCalledWith({ jobId: job.id, clientId: a });
    }
  });

  it("refuses a period over 48 months, no outputs, bad params, foreign clients and persons without CCMA, writing nothing", async () => {
    const mine = await ccmaClient();
    const theirs = await ccmaClient(userB, "30712345671", "Otro");
    const before = await counts();
    const bad = "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.";
    const target = [{ clientId: mine, cuits: [OWN] }];
    const cases: [unknown, string][] = [
      [
        ccma(target, { periodFrom: monthBack(48) }),
        "El período puede abarcar hasta 48 meses y elegiste 49. Acortalo o hacé otra gestión para el resto.",
      ],
      [ccma(target, { outputs: [] }), "Elegí al menos una: Excel, PDF de ARCA o los dos."],
      [ccma(target, { outputs: ["xlsx", "xlsx"] }), "Las salidas no pueden repetirse"],
      [
        ccma(target, { periodFrom: "2000-03" }),
        "El período desde no puede ser anterior a 04/2000.",
      ],
      [
        ccma(target, { periodFrom: monthBack(0), periodTo: monthBack(1) }),
        "El período hasta tiene que ser igual o posterior al desde.",
      ],
      [ccma(target, { periodTo: "2026-13" }), "Período inválido (AAAA-MM)"],
      [ccma(target, { outputs: ["csv"] }), bad],
      [ccma(target, { kinds: ["emitidos"] }), bad],
      [ccma(target, { periodFrom: undefined }), bad],
      [
        ccma([{ clientId: mine, cuits: [OWN, REP_NO] }]),
        "Alguna de las personas elegidas no se puede usar para el CCMA.",
      ],
      [
        ccma([{ clientId: theirs, cuits: ["30712345671"] }]),
        "No encontramos alguno de los clientes elegidos.",
      ],
      [ccma([]), "Elegí al menos un cliente."],
    ];
    for (const [raw, error] of cases) {
      const enqueue = ok();
      expect(await gestiones.launchGestion(userA, raw, enqueue)).toEqual({ ok: false, error });
      expect(enqueue).not.toHaveBeenCalled();
    }
    expect(await counts()).toEqual(before);
  });

  it("offers the own person and the represented ones holding CCMA", async () => {
    const a = await ccmaClient();
    const [client] = await gestiones.listGestionClients(userA);
    expect(client!.id).toBe(a);
    expect(client!.persons.map((p) => [p.cuit, p.gestiones.includes("ccma")])).toEqual(
      expect.arrayContaining([
        [OWN, true],
        [REP_CCMA, true],
        [REP_NO, false],
      ]),
    );
  });

  it("shows the period, outputs, fecha de cálculo, files per person and «Sin CCMA»", async () => {
    const a = await ccmaClient(userA, OWN, "Cliente Ejemplo");
    const [from, to] = [monthBack(11), monthBack(0)];
    const launch = await gestiones.launchGestion(
      userA,
      ccma([{ clientId: a, cuits: [OWN, REP_CCMA] }]),
      ok(),
    );
    if (!launch.ok) throw new Error(`setup failed: ${launch.error}`);
    const jobs = await prisma.operationJob.findMany({ where: { runId: launch.runId } });
    const done = jobs.find((j) => j.targetCuit === OWN)!;
    const none = jobs.find((j) => j.targetCuit === REP_CCMA)!;
    await prisma.operationJob.update({
      where: { id: done.id },
      data: {
        status: "SUCCEEDED",
        result: {
          targetCuit: OWN,
          periodFrom: from,
          periodTo: to,
          calculationDate: "2026-12-12",
          rows: 3,
          files: {},
        },
      },
    });
    const base = `CCMA_${OWN}_${from}_${to}`;
    const pdf = await prisma.artifact.create({
      data: {
        jobId: done.id,
        kind: "ccma-pdf",
        path: `${done.id}/${randomUUID()}.pdf`,
        fileName: `${base}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 98_304,
        deleteAfter: new Date("2027-06-13T15:00:00Z"),
      },
    });
    const xlsx = await prisma.artifact.create({
      data: {
        jobId: done.id,
        kind: "ccma-xlsx",
        path: `${done.id}/${randomUUID()}.xlsx`,
        fileName: `${base}.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        sizeBytes: 18_432,
        deleteAfter: new Date("2027-06-13T15:00:00Z"),
      },
    });
    await prisma.operationJob.update({
      where: { id: none.id },
      data: {
        status: "FAILED",
        error: "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo.",
        errorCode: "NO_CCMA",
      },
    });

    const detail = await detailOf(userA, launch.runId);

    expect(detail).toMatchObject({
      operationId: "ccma",
      files: 2,
      retryableJobs: 0,
      ccma: {
        periodFrom: from,
        periodTo: to,
        months: 12,
        outputs: ["xlsx", "pdf"],
        calculationDates: ["2026-12-12"],
      },
    });
    const view = (cuit: string) => detail!.jobs.find((j) => j.targetCuit === cuit)!;
    expect(view(OWN)).toMatchObject({ phase: "done", noCcma: false });
    expect(view(OWN).ccmaFiles).toEqual([
      {
        output: "xlsx",
        kind: "ccma-xlsx",
        id: xlsx.id,
        fileName: `${base}.xlsx`,
        sizeBytes: 18_432,
        deleteAfter: "2027-06-13",
      },
      {
        output: "pdf",
        kind: "ccma-pdf",
        id: pdf.id,
        fileName: `${base}.pdf`,
        sizeBytes: 98_304,
        deleteAfter: "2027-06-13",
      },
    ]);
    expect(view(REP_CCMA)).toMatchObject({
      phase: "fail",
      noCcma: true,
      retryable: false,
      advice: null,
      ccmaFiles: [],
    });
    expect(JSON.stringify(detail)).not.toContain(`${done.id}/`);

    const [item] = await gestiones.listGestiones(userA);
    expect(item).toMatchObject({
      operationId: "ccma",
      texts: {
        gets: "Excel + PDF de ARCA",
        period: [from, to].map((month) => month.split("-").reverse().join("/")).join(" a "),
      },
    });
  });
});
