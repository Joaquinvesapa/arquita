import { prisma } from "@arquita/db";
import { describe, expect, it, vi } from "vitest";

import { readKinds, readParams } from "../gestiones/mis-comprobantes/server.ts";
import {
  dbEnabled,
  gestionesDb,
  OTHER,
  OWN,
  REP_NO,
  REP_OK,
  SERVICE,
  isoDaysAgo,
  period,
} from "../test/gestiones-db.ts";
import type { EnqueueOperationJob } from "./credential-checks.ts";
import { ENQUEUE_FAILED_MESSAGE } from "./gestion-states.ts";
import * as gestiones from "./gestiones.ts";

vi.mock("server-only", () => ({}));

// What every gestión shares, with Mis Comprobantes as the example. What each one adds is in
// src/gestiones/<id>/gestiones.db.test.ts.
describe.skipIf(!dbEnabled)("gestiones (database)", () => {
  const { counts, input, newClient, ok, registralClient, userA, userB, withRepresentees } =
    gestionesDb();

  /** The detail with the kinds of each job. */
  async function detailOf(userId: string, runId: string) {
    const run = await gestiones.getGestion(userId, runId);
    if (!run) return null;
    const { kinds } = readParams(run.params);
    const jobs = run.jobs.map((job) => ({ ...job, kinds: readKinds(job, kinds) }));
    const ids = jobs.flatMap((job) => job.kinds.flatMap((kind) => [kind.csvId, kind.xlsxId]));
    return { ...run, kinds, jobs, files: ids.filter((id) => id !== null).length };
  }

  describe("launchGestion", () => {
    it("creates one run with one job per client and person, and enqueues each keyed by client", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const b = await newClient(userA, "30712345671");
      const enqueue = ok();

      const result = await gestiones.launchGestion(
        userA,
        input([
          { clientId: a, cuits: [OWN, REP_OK] },
          { clientId: b, cuits: ["30712345671"] },
        ]),
        enqueue,
      );

      expect(result).toMatchObject({ ok: true, jobs: 3, notQueued: 0 });
      if (!result.ok) throw new Error("unreachable");
      const stored = await prisma.operationRun.findUniqueOrThrow({
        where: { id: result.runId },
        include: { jobs: true },
      });
      expect(stored).toMatchObject({
        userId: userA,
        operationType: "mis-comprobantes",
        params: { kinds: ["emitidos", "recibidos"], ...period },
      });
      expect(stored.jobs.map((j) => `${j.clientId}:${j.targetCuit}`).sort()).toEqual(
        [`${a}:${OWN}`, `${a}:${REP_OK}`, `${b}:30712345671`].sort(),
      );
      expect(stored.jobs.every((j) => j.status === "QUEUED" && j.attempts === 0)).toBe(true);
      expect(enqueue).toHaveBeenCalledTimes(3);
      for (const job of stored.jobs) {
        expect(enqueue).toHaveBeenCalledWith({ jobId: job.id, clientId: job.clientId });
      }
    });

    it("refuses another accountant's client and creates nothing", async () => {
      const mine = await newClient(userA, OWN);
      const theirs = await newClient(userB, "30712345671");
      const enqueue = ok();
      const before = await counts();

      const result = await gestiones.launchGestion(
        userA,
        input([
          { clientId: mine, cuits: [OWN] },
          { clientId: theirs, cuits: ["30712345671"] },
        ]),
        enqueue,
      );

      expect(result).toEqual({
        ok: false,
        error: "No encontramos alguno de los clientes elegidos.",
      });
      expect(await counts()).toEqual(before);
      expect(enqueue).not.toHaveBeenCalled();
    });

    it("refuses a person that is not the client's own or a represented one", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const before = await counts();
      for (const cuit of [REP_NO, OTHER]) {
        const enqueue = ok();
        const result = await gestiones.launchGestion(
          userA,
          input([{ clientId: a, cuits: [OWN, cuit] }]),
          enqueue,
        );
        expect(result).toEqual({
          ok: false,
          error: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
        });
        expect(enqueue).not.toHaveBeenCalled();
      }
      expect(await counts()).toEqual(before);
    });

    it("keeps Mis Comprobantes as it was: its own service rule, payload and run params", async () => {
      const a = await registralClient();
      // REP_OK holds only Sistema registral, REP_NO holds only Mis Comprobantes.
      expect(
        await gestiones.launchGestion(userA, input([{ clientId: a, cuits: [OWN, REP_OK] }]), ok()),
      ).toEqual({
        ok: false,
        error: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
      });
      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN, REP_NO] }]),
        ok(),
      );
      expect(result).toMatchObject({ ok: true, jobs: 2 });
      if (!result.ok) throw new Error("unreachable");
      expect(
        await prisma.operationRun.findUniqueOrThrow({ where: { id: result.runId } }),
      ).toMatchObject({
        operationType: "mis-comprobantes",
        params: { kinds: ["emitidos", "recibidos"], ...period },
      });
    });

    it("refuses a represented person of another client of the same accountant", async () => {
      const a = await newClient(userA, OWN);
      const b = await newClient(userA, "30712345671");
      await withRepresentees(a);
      const before = await counts();

      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: b, cuits: ["30712345671", REP_OK] }]),
        ok(),
      );

      expect(result.ok).toBe(false);
      expect(await counts()).toEqual(before);
    });

    it("refuses clients that cannot run, naming them and the reason", async () => {
      const inactive = await newClient(userA, OWN, "Inactivo SA");
      await prisma.client.update({ where: { id: inactive }, data: { active: false } });
      const noKey = await newClient(userA, "30712345671", "Sin Clave SA");
      await prisma.arcaCredential.delete({ where: { clientId: noKey } });
      const rejected = await newClient(userA, OTHER, "Rechazada SA");
      await prisma.arcaCredential.update({
        where: { clientId: rejected },
        data: { lastLoginOk: false },
      });
      const before = await counts();

      const cases = [
        [
          inactive,
          OWN,
          "Inactivo SA: Cliente inactivo. Activalo desde su ficha para poder elegirlo.",
        ],
        [
          noKey,
          "30712345671",
          "Sin Clave SA: Todavía no tiene clave fiscal. Cargala en su ficha para poder entrar a ARCA.",
        ],
        [
          rejected,
          OTHER,
          "Rechazada SA: ARCA rechazó su clave fiscal. Cargá la clave nueva en su ficha.",
        ],
      ] as const;
      for (const [clientId, cuit, error] of cases) {
        const enqueue = ok();
        const result = await gestiones.launchGestion(
          userA,
          input([{ clientId, cuits: [cuit] }]),
          enqueue,
        );
        expect(result).toEqual({ ok: false, error });
        expect(enqueue).not.toHaveBeenCalled();
      }
      expect(await counts()).toEqual(before);
    });

    it("with the relations check off, refuses a stored representee and creates nothing", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a, false);
      const enqueue = ok();
      const before = await counts();

      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN, REP_OK] }]),
        enqueue,
      );

      expect(result).toEqual({
        ok: false,
        error: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
      });
      expect(await counts()).toEqual(before);
      expect(enqueue).not.toHaveBeenCalled();
      // The own person still works, and the representees stay stored.
      expect(
        await gestiones.launchGestion(userA, input([{ clientId: a, cuits: [OWN] }]), ok()),
      ).toMatchObject({ ok: true, jobs: 1 });
      expect(await prisma.clientRepresentee.count({ where: { clientId: a } })).toBe(2);
    });

    it("refuses every crafted launch and creates nothing", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const a2 = await newClient(userA, "30712345671");
      await prisma.client.update({ where: { id: a2 }, data: { hasRelations: true } });
      await prisma.clientRepresentee.create({
        data: { clientId: a2, cuit: "27111111114", name: "X", services: [SERVICE] },
      });
      const b = await newClient(userB, OTHER);
      const inactive = await newClient(userA, "20123456786");
      await prisma.client.update({ where: { id: inactive }, data: { active: false } });
      const rejected = await newClient(userA, "20111111112");
      await prisma.arcaCredential.updateMany({
        where: { clientId: rejected },
        data: { lastLoginOk: false },
      });
      const noKey = await newClient(userA, "27222222221");
      await prisma.arcaCredential.deleteMany({ where: { clientId: noKey } });
      const own = [{ clientId: a, cuits: [OWN] }];

      const cases: [string, unknown][] = [
        ["other accountant client", input([{ clientId: b, cuits: [OTHER] }])],
        ["mixed valid and other", input([...own, { clientId: b, cuits: [OTHER] }])],
        ["representee of another client", input([{ clientId: a, cuits: ["27111111114"] }])],
        ["representee without the service", input([{ clientId: a, cuits: [OWN, REP_NO] }])],
        ["formatted cuit", input([{ clientId: a, cuits: ["20-28456123-7"] }])],
        [
          "repeated client",
          input([
            { clientId: a, cuits: [OWN] },
            { clientId: a, cuits: [REP_OK] },
          ]),
        ],
        ["repeated cuit", input([{ clientId: a, cuits: [OWN, OWN] }])],
        ["empty selection", input([])],
        ["empty cuits", input([{ clientId: a, cuits: [] }])],
        ["kinds empty", input(own, { kinds: [] })],
        ["kinds repeated", input(own, { kinds: ["emitidos", "emitidos"] })],
        ["kinds ambos", input(own, { kinds: ["ambos"] })],
        ["kinds uppercase", input(own, { kinds: ["EMITIDOS"] })],
        ["kinds string", input(own, { kinds: "emitidos" })],
        ["366 days", input(own, { dateFrom: isoDaysAgo(366), dateTo: isoDaysAgo(1) })],
        ["to = today", input(own, { dateFrom: isoDaysAgo(3), dateTo: isoDaysAgo(0) })],
        ["from after to", input(own, { dateFrom: isoDaysAgo(2), dateTo: isoDaysAgo(3) })],
        ["impossible date", input(own, { dateFrom: "2026-02-30" })],
        ["internal operation", input(own, { operation: "sync-relations" })],
        ["verify operation", input(own, { operation: "verify-credential" })],
        ["inactive client", input([...own, { clientId: inactive, cuits: ["20123456786"] }])],
        ["rejected clave", input([{ clientId: rejected, cuits: ["20111111112"] }])],
        ["no clave", input([{ clientId: noKey, cuits: ["27222222221"] }])],
        ["null", null],
        [
          "301 jobs",
          input(Array.from({ length: 301 }, (_, i) => ({ clientId: `x${i}`, cuits: [OWN] }))),
        ],
      ];
      const enqueue = ok();
      const accepted: string[] = [];
      for (const [name, raw] of cases) {
        const result = await gestiones.launchGestion(userA, raw, enqueue);
        if (result.ok) accepted.push(name);
      }
      expect(accepted).toEqual([]);
      expect(enqueue).not.toHaveBeenCalled();
      expect(await counts()).toEqual({ runs: 0, jobs: 0 });
    });

    it("accepts 365 inclusive days ending yesterday", async () => {
      const a = await newClient(userA, OWN);
      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }], {
          dateFrom: isoDaysAgo(365),
          dateTo: isoDaysAgo(1),
        }),
        ok(),
      );
      expect(result.ok).toBe(true);
    });

    it("rejects invalid params, unknown and internal operations", async () => {
      const a = await newClient(userA, OWN);
      const targets = [{ clientId: a, cuits: [OWN] }];
      const before = await counts();
      const bad: [Record<string, unknown>, string][] = [
        [{ dateFrom: isoDaysAgo(400) }, "El período no puede superar los 365 días"],
        [{ dateTo: isoDaysAgo(0) }, "La fecha hasta tiene que ser como máximo ayer"],
        [
          { dateFrom: isoDaysAgo(2), dateTo: isoDaysAgo(8) },
          "La fecha desde no puede ser posterior a la fecha hasta",
        ],
        [{ kinds: [] }, "Elegí al menos un tipo de comprobante"],
        [{ operation: "verify-credential" }, "Esa operación no está disponible."],
        [{ operation: "sync-relations" }, "Esa operación no está disponible."],
        [{ operation: "nope" }, "Esa operación no está disponible."],
      ];
      for (const [over, error] of bad) {
        const enqueue = ok();
        expect(await gestiones.launchGestion(userA, input(targets, over), enqueue)).toEqual({
          ok: false,
          error,
        });
        expect(enqueue).not.toHaveBeenCalled();
      }
      expect(await counts()).toEqual(before);
    });

    it("says which operation it does not know only when the rest of the request is complete", async () => {
      const a = await newClient(userA, OWN);
      const targets = [{ clientId: a, cuits: [OWN] }];
      const unknown = "Esa operación no está disponible.";
      const bad = "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.";
      const enqueue = ok();
      const cases: [unknown, string][] = [
        [input([], { operation: "nope" }), unknown],
        [input([{ clientId: "x", cuits: [] }], { operation: "nope", kinds: ["?"] }), unknown],
        [input(targets, { operation: "nope", targets: "x" }), bad],
        [input(targets, { operation: "nope", kinds: "emitidos" }), bad],
        [{ operation: "nope", targets }, bad],
        [{ operation: "sync-relations", targets }, bad],
        [{ operation: "toString", targets }, bad],
        [input(targets, { operation: 5 }), bad],
        [input(targets, { operation: undefined }), bad],
        [[], bad],
        [undefined, bad],
      ];
      for (const [raw, error] of cases) {
        expect(await gestiones.launchGestion(userA, raw, enqueue)).toEqual({ ok: false, error });
      }
      expect(enqueue).not.toHaveBeenCalled();
      expect(await counts()).toEqual({ runs: 0, jobs: 0 });
    });

    it("rejects an empty selection, repeated clients and repeated persons", async () => {
      const a = await newClient(userA, OWN);
      const before = await counts();
      const enqueue = ok();
      for (const targets of [
        [],
        [{ clientId: a, cuits: [] }],
        [{ clientId: a, cuits: [OWN, OWN] }],
        [
          { clientId: a, cuits: [OWN] },
          { clientId: a, cuits: [OWN] },
        ],
      ]) {
        const result = await gestiones.launchGestion(userA, input(targets), enqueue);
        expect(result.ok).toBe(false);
      }
      expect(await gestiones.launchGestion(userA, "garbage", enqueue)).toMatchObject({ ok: false });
      expect(await counts()).toEqual(before);
      expect(enqueue).not.toHaveBeenCalled();
    });

    it("marks the jobs it could not queue as failed and keeps the rest", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const enqueue = vi
        .fn<EnqueueOperationJob>()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error("connection details postgres://secret"));

      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN, REP_OK] }]),
        enqueue,
      );

      expect(result).toMatchObject({ ok: true, jobs: 2, notQueued: 1 });
      if (!result.ok) throw new Error("unreachable");
      const jobs = await prisma.operationJob.findMany({ where: { runId: result.runId } });
      expect(jobs.filter((j) => j.status === "QUEUED")).toHaveLength(1);
      const failed = jobs.find((j) => j.status === "FAILED");
      expect(failed?.error).toBe(ENQUEUE_FAILED_MESSAGE);
      expect(failed?.errorCode).toBe("ENQUEUE_FAILED");
      expect(JSON.stringify(failed)).not.toContain("secret");
    });

    it("fails the whole run when nothing could be queued", async () => {
      const a = await newClient(userA, OWN);
      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }]),
        vi.fn<EnqueueOperationJob>().mockRejectedValue(new Error("down")),
      );
      expect(result).toEqual({ ok: false, error: ENQUEUE_FAILED_MESSAGE });
      const runs = await prisma.operationRun.findMany({ where: { userId: userA } });
      expect(runs).toHaveLength(1);
      expect(runs[0]?.status).toBe("FAILED");
    });
  });

  describe("listGestionClients", () => {
    it("returns only the accountant's clients with persons, never a clave", async () => {
      const a = await newClient(userA, OWN, "Martín");
      await withRepresentees(a);
      await newClient(userB, "30712345671", "Ajeno");

      const list = await gestiones.listGestionClients(userA);

      expect(list.map((c) => c.name)).toEqual(["Martín"]);
      expect(list[0]).toMatchObject({
        id: a,
        active: true,
        hasCredential: true,
        credentialStatus: "untested",
        hasRelations: true,
      });
      expect(list[0]?.persons.map((p) => [p.cuit, p.hasService])).toEqual([
        [OWN, true],
        [REP_OK, true],
        [REP_NO, false],
      ]);
      expect(JSON.stringify(list)).not.toMatch(/ciphertext|clave-secreta/i);
    });
  });

  describe("listGestionClients with the relations check off", () => {
    it("offers only the own person while the representees stay stored", async () => {
      const a = await newClient(userA, OWN, "Martín");
      await withRepresentees(a, false);

      const [client] = await gestiones.listGestionClients(userA);

      expect(client?.persons.map((p) => p.cuit)).toEqual([OWN]);
      expect(await prisma.clientRepresentee.count({ where: { clientId: a } })).toBe(2);
    });
  });

  describe("listGestiones and getGestion", () => {
    async function launched(userId: string, clientId: string, cuits: string[]) {
      const result = await gestiones.launchGestion(userId, input([{ clientId, cuits }]), ok());
      if (!result.ok) throw new Error(`setup failed: ${result.error}`);
      return result.runId;
    }

    it("lists only the accountant's gestiones, without internal operations", async () => {
      const a = await newClient(userA, OWN);
      const theirs = await newClient(userB, "30712345671");
      const runId = await launched(userA, a, [OWN]);
      await launched(userB, theirs, ["30712345671"]);
      for (const operationType of ["verify-credential", "sync-relations"]) {
        await prisma.operationRun.create({
          data: {
            userId: userA,
            operationType,
            params: {},
            jobs: { create: { clientId: a, targetCuit: OWN } },
          },
        });
      }

      const list = await gestiones.listGestiones(userA);

      expect(list.map((g) => g.id)).toEqual([runId]);
      expect(list[0]).toMatchObject({
        operationLabel: "Descargar Mis Comprobantes",
        progress: { total: 1, done: 0, failed: 0, active: 1 },
        state: "running",
        texts: {
          gets: "Emitidos y recibidos",
          period: [period.dateFrom, period.dateTo]
            .map((day) => day.split("-").reverse().join("/"))
            .join(" – "),
        },
      });
    });

    it("shows the CSV and the warning for a kind whose export format changed", async () => {
      const a = await newClient(userA, OWN, "Martín Gutiérrez");
      const runId = await launched(userA, a, [OWN]);
      const job = (await prisma.operationJob.findMany({ where: { runId } }))[0]!;
      await prisma.operationJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          result: {
            targetCuit: OWN,
            parserVersion: "v2",
            kinds: {
              emitidos: {
                count: null,
                csvFile: {},
                xlsxFile: null,
                warning: "EXPORT_FORMAT_CHANGED",
              },
              recibidos: { count: 3, csvFile: {}, xlsxFile: {} },
            },
          },
        },
      });
      const csv = await prisma.artifact.create({
        data: {
          jobId: job.id,
          kind: "mis-comprobantes-emitidos-csv",
          path: `${runId}/${job.id}/e.csv`,
          fileName: "e.csv",
          mimeType: "text/csv",
          sizeBytes: 1,
        },
      });

      const detail = await detailOf(userA, runId);

      expect(detail!.jobs[0]!.phase).toBe("done");
      expect(detail!.jobs[0]!.kinds).toEqual([
        {
          kind: "emitidos",
          state: "done",
          count: null,
          csvId: csv.id,
          xlsxId: null,
          warning: "EXPORT_FORMAT_CHANGED",
        },
        { kind: "recibidos", state: "done", count: 3, csvId: null, xlsxId: null, warning: null },
      ]);
      expect(detail!.files).toBe(1);
    });

    it("shows the detail with person names, phases, counts and downloads", async () => {
      const a = await newClient(userA, OWN, "Martín Gutiérrez");
      await withRepresentees(a);
      const runId = await launched(userA, a, [OWN, REP_OK]);
      const jobs = await prisma.operationJob.findMany({ where: { runId } });
      const own = jobs.find((j) => j.targetCuit === OWN)!;
      const rep = jobs.find((j) => j.targetCuit === REP_OK)!;
      await prisma.operationJob.update({
        where: { id: own.id },
        data: {
          status: "SUCCEEDED",
          result: {
            targetCuit: OWN,
            parserVersion: "x",
            kinds: {
              emitidos: { count: 42, csvFile: {}, xlsxFile: {} },
              recibidos: { count: 0, csvFile: null, xlsxFile: null },
            },
          },
        },
      });
      const artifact = await prisma.artifact.create({
        data: {
          jobId: own.id,
          kind: "mis-comprobantes-emitidos-csv",
          path: `${runId}/${own.id}/a.csv`,
          fileName: "a.csv",
          mimeType: "text/csv",
          sizeBytes: 1,
        },
      });
      await prisma.operationJob.update({
        where: { id: rep.id },
        data: { status: "RUNNING", step: "OPERATION", attempts: 1 },
      });

      const detail = await detailOf(userA, runId);

      expect(detail).toMatchObject({ id: runId, clients: 1, state: "running" });
      const ownView = detail!.jobs.find((j) => j.targetCuit === OWN)!;
      expect(ownView).toMatchObject({
        clientName: "Martín Gutiérrez",
        personName: "Martín Gutiérrez",
        own: true,
        phase: "done",
      });
      expect(ownView.kinds).toEqual([
        {
          kind: "emitidos",
          state: "done",
          count: 42,
          csvId: artifact.id,
          xlsxId: null,
          warning: null,
        },
        { kind: "recibidos", state: "done", count: 0, csvId: null, xlsxId: null, warning: null },
      ]);
      const repView = detail!.jobs.find((j) => j.targetCuit === REP_OK)!;
      expect(repView).toMatchObject({
        personName: "Fideicomiso Los Aromos",
        own: false,
        phase: "down",
      });
      expect(repView.kinds.map((k) => k.state)).toEqual(["doing", "doing"]);
      expect(detail!.files).toBe(1);
      // No filesystem path ever reaches the page.
      expect(JSON.stringify(detail)).not.toContain(`${runId}/${own.id}`);
    });

    it("shows every kind waiting right after the launch", async () => {
      const a = await newClient(userA, OWN);
      const launch = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const detail = await detailOf(userA, launch.runId);
      expect(detail).toMatchObject({
        operationId: "mis-comprobantes",
        kinds: ["emitidos", "recibidos"],
      });
      expect(detail!.jobs[0]!.kinds.map((k) => k.state)).toEqual(["wait", "wait"]);
    });

    it("returns null for another accountant's run and for internal runs", async () => {
      const a = await newClient(userA, OWN);
      const theirs = await newClient(userB, "30712345671");
      const mine = await launched(userA, a, [OWN]);
      const foreign = await launched(userB, theirs, ["30712345671"]);
      const internal = await prisma.operationRun.create({
        data: { userId: userA, operationType: "verify-credential", params: {} },
      });

      expect(await detailOf(userA, mine)).not.toBeNull();
      expect(await detailOf(userA, foreign)).toBeNull();
      expect(await detailOf(userA, internal.id)).toBeNull();
      expect(await detailOf(userA, "not-a-run")).toBeNull();
    });
  });

  describe("files removed by the retention cleanup", () => {
    async function succeededJob(clientId: string, operation: string, cuit = OWN) {
      const runRow = await prisma.operationRun.create({
        data: {
          userId: userA,
          operationType: operation,
          params:
            operation === "mis-comprobantes" ? { ...period, kinds: ["emitidos", "recibidos"] } : {},
        },
      });
      return prisma.operationJob.create({
        data: { runId: runRow.id, clientId, targetCuit: cuit, status: "SUCCEEDED" },
      });
    }

    it("flags a Mis Comprobantes job whose files were deleted, with no downloads and no ZIP files", async () => {
      const clientId = await newClient(userA, OWN, "Martín Gutiérrez");
      const job = await succeededJob(clientId, "mis-comprobantes");
      await prisma.operationJob.update({
        where: { id: job.id },
        data: {
          filesDeletedAt: new Date(),
          result: {
            targetCuit: OWN,
            parserVersion: "x",
            kinds: { emitidos: { count: 42, csvFile: {}, xlsxFile: {} } },
          },
        },
      });

      const detail = await detailOf(userA, job.runId);

      expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1, state: "completed" });
      expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
      expect(detail!.jobs[0]!.kinds.every((k) => k.csvId === null && k.xlsxId === null)).toBe(true);
    });

    it("does not flag jobs whose files are still there", async () => {
      const clientId = await newClient(userA, OWN, "Cliente");
      const job = await succeededJob(clientId, "mis-comprobantes");
      await prisma.artifact.create({
        data: {
          jobId: job.id,
          kind: "mis-comprobantes-emitidos-csv",
          path: `${job.runId}/${job.id}/a.csv`,
          fileName: "a.csv",
          mimeType: "text/csv",
          sizeBytes: 1,
          deleteAfter: new Date(Date.now() + 86_400_000),
        },
      });

      const detail = await detailOf(userA, job.runId);

      expect(detail).toMatchObject({ files: 1, filesDeletedJobs: 0 });
      expect(detail!.jobs[0]!.filesDeleted).toBe(false);
    });
  });

  describe("retryFailedJobs", () => {
    async function failedRun(error: string, errorCode: string | null = null) {
      const a = await newClient(userA, OWN);
      const result = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }]),
        ok(),
      );
      if (!result.ok) throw new Error("setup failed");
      const [job] = await prisma.operationJob.findMany({ where: { runId: result.runId } });
      await prisma.operationJob.update({
        where: { id: job!.id },
        data: { status: "FAILED", error, errorCode, attempts: 3, finishedAt: new Date() },
      });
      await prisma.operationRun.update({
        where: { id: result.runId },
        data: { status: "FAILED", finishedAt: new Date() },
      });
      return { clientId: a, runId: result.runId, jobId: job!.id };
    }

    it("requeues a failed job that an ARCA outage broke", async () => {
      const { runId, jobId, clientId } = await failedRun(
        "ARCA no está respondiendo, se va a reintentar",
      );
      const enqueue = ok();

      const result = await gestiones.retryFailedJobs(userA, runId, enqueue);

      expect(result).toEqual({ ok: true, retried: 1 });
      expect(enqueue).toHaveBeenCalledExactlyOnceWith({ jobId, clientId });
      const job = await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job).toMatchObject({
        status: "QUEUED",
        step: null,
        attempts: 0,
        error: null,
        errorCode: null,
        finishedAt: null,
      });
      const stored = await prisma.operationRun.findUniqueOrThrow({ where: { id: runId } });
      expect(stored).toMatchObject({ status: "RUNNING", finishedAt: null });
    });

    it("requeues an ARCA_UNAVAILABLE failure whatever its message says, and clears the code", async () => {
      const { runId, jobId, clientId } = await failedRun(
        "ARCA no pudo entregar el archivo, se va a reintentar",
        "ARCA_UNAVAILABLE",
      );
      const enqueue = ok();

      expect(await gestiones.retryFailedJobs(userA, runId, enqueue)).toEqual({
        ok: true,
        retried: 1,
      });
      expect(enqueue).toHaveBeenCalledExactlyOnceWith({ jobId, clientId });
      expect(await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } })).toMatchObject({
        status: "QUEUED",
        error: null,
        errorCode: null,
      });
    });

    it("requeues every retryable code and none of the others", async () => {
      const codes: [string, boolean][] = [
        ["ARCA_UNAVAILABLE", true],
        ["BROWSER_CRASHED", true],
        ["INTERRUPTED", true],
        ["ENQUEUE_FAILED", true],
        ["INVALID_CREDENTIALS", false],
        ["WRONG_PERSON", false],
        ["PERSON_NOT_AVAILABLE", false],
        ["SERVICE_NOT_ENABLED", false],
        ["EXPORT_FORMAT_CHANGED", false],
        ["INTERNAL", false],
      ];
      const observed: [string, boolean, boolean, number, string][] = [];
      for (const [code] of codes) {
        await prisma.operationRun.deleteMany({ where: { userId: userA } });
        await prisma.client.deleteMany({ where: { userId: userA } });
        const { runId, jobId } = await failedRun("Mensaje cualquiera", code);
        const detail = await detailOf(userA, runId);
        const enqueue = ok();
        const result = await gestiones.retryFailedJobs(userA, runId, enqueue);
        const job = await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
        observed.push([
          code,
          detail?.jobs[0]?.retryable === true,
          result.ok,
          enqueue.mock.calls.length,
          job.status,
        ]);
      }
      expect(observed).toEqual(
        codes.map(([code, retryable]) => [
          code,
          retryable,
          retryable,
          retryable ? 1 : 0,
          retryable ? "QUEUED" : "FAILED",
        ]),
      );
    });

    it("never requeues failures that need a fix first", async () => {
      const { runId, jobId } = await failedRun("ARCA rechazó el CUIT o la clave fiscal");
      const enqueue = ok();

      const result = await gestiones.retryFailedJobs(userA, runId, enqueue);

      expect(result).toEqual({ ok: false, error: "No hay trabajos para reintentar." });
      expect(enqueue).not.toHaveBeenCalled();
      const job = await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job.status).toBe("FAILED");
    });

    it("does not retry for a client whose clave ARCA rejected", async () => {
      const { runId, jobId, clientId } = await failedRun(
        "ARCA no está respondiendo, se va a reintentar",
      );
      await prisma.arcaCredential.update({ where: { clientId }, data: { lastLoginOk: false } });
      const enqueue = ok();

      expect(await gestiones.retryFailedJobs(userA, runId, enqueue)).toMatchObject({ ok: false });
      expect(enqueue).not.toHaveBeenCalled();
      expect((await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        "FAILED",
      );
    });

    it("refuses another accountant's run and changes nothing", async () => {
      const { runId, jobId } = await failedRun("ARCA no está respondiendo, se va a reintentar");
      const enqueue = ok();

      const result = await gestiones.retryFailedJobs(userB, runId, enqueue);

      expect(result).toEqual({ ok: false, error: "No encontramos esa gestión." });
      expect(enqueue).not.toHaveBeenCalled();
      expect((await prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
        "FAILED",
      );
    });

    it("six concurrent clicks enqueue each retryable job once and keep the others failed", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const launch = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN, REP_OK] }]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const jobs = await prisma.operationJob.findMany({
        where: { runId: launch.runId },
        orderBy: { targetCuit: "asc" },
      });
      await prisma.operationJob.update({
        where: { id: jobs[0]!.id },
        data: { status: "FAILED", error: "x", errorCode: "ARCA_UNAVAILABLE" },
      });
      await prisma.operationJob.update({
        where: { id: jobs[1]!.id },
        data: { status: "FAILED", error: "y", errorCode: "INVALID_CREDENTIALS" },
      });
      const before = await prisma.operationJob.findMany({
        where: { runId: launch.runId },
        select: { status: true, error: true },
        orderBy: { targetCuit: "asc" },
      });
      const stranger = ok();
      expect(await gestiones.retryFailedJobs(userB, launch.runId, stranger)).toEqual({
        ok: false,
        error: "No encontramos esa gestión.",
      });
      expect(stranger).not.toHaveBeenCalled();

      const enqueue = ok();
      const results = await Promise.all(
        Array.from({ length: 6 }, () => gestiones.retryFailedJobs(userA, launch.runId, enqueue)),
      );

      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(enqueue).toHaveBeenCalledTimes(1);
      const after = await prisma.operationJob.findMany({
        where: { runId: launch.runId },
        select: { status: true, error: true },
        orderBy: { targetCuit: "asc" },
      });
      expect(before.map((j) => j.status)).toEqual(["FAILED", "FAILED"]);
      expect(after.map((j) => j.status)).toEqual(["QUEUED", "FAILED"]);
    });

    it("retries only the chosen jobs of the run and not twice at once", async () => {
      const { runId, jobId } = await failedRun("ARCA no está respondiendo, se va a reintentar");
      const enqueue = ok();

      const results = await Promise.all([
        gestiones.retryFailedJobs(userA, runId, enqueue, [jobId]),
        gestiones.retryFailedJobs(userA, runId, enqueue, [jobId]),
      ]);

      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(enqueue).toHaveBeenCalledOnce();
      expect(await gestiones.retryFailedJobs(userA, runId, enqueue, ["other-job"])).toMatchObject({
        ok: false,
      });
    });
  });
});
