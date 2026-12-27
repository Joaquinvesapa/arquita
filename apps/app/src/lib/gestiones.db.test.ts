import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { EnqueueOperationJob } from "./credential-checks.ts";
import { ENQUEUE_FAILED_MESSAGE } from "./gestion-states.ts";

vi.mock("server-only", () => ({}));

/**
 * Integration tests against a real Postgres, like credential-checks.db.test.ts: throw-away
 * users removed in `afterAll` (clients, runs, jobs and artifacts cascade). Opt in with
 * CLIENTS_DB_TEST=1 and DATABASE_URL. The queue is a fake `enqueue`: nothing reaches pg-boss.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const OWN = "20284561237";
const REP_OK = "30715984326";
const REP_NO = "30716200154";
const OTHER = "20331112225";
const SERVICE = "Mis Comprobantes";

function isoDaysAgo(days: number): string {
  const ms = Date.now() - days * 86_400_000;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

const period = { dateFrom: isoDaysAgo(8), dateTo: isoDaysAgo(2) };

describe.skipIf(!enabled)("gestiones (database)", () => {
  const key = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `ge-a-${run}`;
  const userB = `ge-b-${run}`;
  let db: typeof import("@arquita/db");
  let clients: typeof import("./clients.ts");
  let gestiones: typeof import("./gestiones.ts");

  async function newClient(userId: string, cuit: string, name = "Cliente") {
    const result = await clients.createClientForUser(
      userId,
      { name, cuit, ivaCondition: null, clave: "clave-secreta" },
      key,
    );
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    return result.id;
  }

  async function withRepresentees(clientId: string, hasRelations = true) {
    await db.prisma.client.update({
      where: { id: clientId },
      data: { hasRelations, relationsSyncedAt: new Date() },
    });
    await db.prisma.clientRepresentee.createMany({
      data: [
        { clientId, cuit: REP_OK, name: "Fideicomiso Los Aromos", services: [SERVICE] },
        { clientId, cuit: REP_NO, name: "Sucesión de Hugo", services: ["Libro de IVA Digital"] },
      ],
    });
  }

  function input(
    targets: { clientId: string; cuits: string[] }[],
    over: Record<string, unknown> = {},
  ) {
    return {
      operation: "mis-comprobantes",
      kinds: ["emitidos", "recibidos"],
      ...period,
      targets,
      ...over,
    };
  }

  async function counts() {
    const [runs, jobs] = await Promise.all([
      db.prisma.operationRun.count({ where: { userId: { in: [userA, userB] } } }),
      db.prisma.operationJob.count({ where: { run: { userId: { in: [userA, userB] } } } }),
    ]);
    return { runs, jobs };
  }

  const ok = () => vi.fn<EnqueueOperationJob>(() => Promise.resolve());

  beforeAll(async () => {
    db = await import("@arquita/db");
    clients = await import("./clients.ts");
    gestiones = await import("./gestiones.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
  });

  beforeEach(async () => {
    await db.prisma.operationRun.deleteMany({ where: { userId: { in: [userA, userB] } } });
    await db.prisma.client.deleteMany({ where: { userId: { in: [userA, userB] } } });
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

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
      const stored = await db.prisma.operationRun.findUniqueOrThrow({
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
      await db.prisma.client.update({ where: { id: inactive }, data: { active: false } });
      const noKey = await newClient(userA, "30712345671", "Sin Clave SA");
      await db.prisma.arcaCredential.delete({ where: { clientId: noKey } });
      const rejected = await newClient(userA, OTHER, "Rechazada SA");
      await db.prisma.arcaCredential.update({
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
      expect(await db.prisma.clientRepresentee.count({ where: { clientId: a } })).toBe(2);
    });

    it("refuses every crafted launch and creates nothing", async () => {
      const a = await newClient(userA, OWN);
      await withRepresentees(a);
      const a2 = await newClient(userA, "30712345671");
      await db.prisma.client.update({ where: { id: a2 }, data: { hasRelations: true } });
      await db.prisma.clientRepresentee.create({
        data: { clientId: a2, cuit: "27111111114", name: "X", services: [SERVICE] },
      });
      const b = await newClient(userB, OTHER);
      const inactive = await newClient(userA, "20123456786");
      await db.prisma.client.update({ where: { id: inactive }, data: { active: false } });
      const rejected = await newClient(userA, "20111111112");
      await db.prisma.arcaCredential.updateMany({
        where: { clientId: rejected },
        data: { lastLoginOk: false },
      });
      const noKey = await newClient(userA, "27222222221");
      await db.prisma.arcaCredential.deleteMany({ where: { clientId: noKey } });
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
      const jobs = await db.prisma.operationJob.findMany({ where: { runId: result.runId } });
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
      const runs = await db.prisma.operationRun.findMany({ where: { userId: userA } });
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
      expect(await db.prisma.clientRepresentee.count({ where: { clientId: a } })).toBe(2);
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
        await db.prisma.operationRun.create({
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
      const job = (await db.prisma.operationJob.findMany({ where: { runId } }))[0]!;
      await db.prisma.operationJob.update({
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
      const csv = await db.prisma.artifact.create({
        data: {
          jobId: job.id,
          kind: "mis-comprobantes-emitidos-csv",
          path: `${runId}/${job.id}/e.csv`,
          fileName: "e.csv",
          mimeType: "text/csv",
          sizeBytes: 1,
        },
      });

      const detail = await gestiones.getGestion(userA, runId);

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
      const jobs = await db.prisma.operationJob.findMany({ where: { runId } });
      const own = jobs.find((j) => j.targetCuit === OWN)!;
      const rep = jobs.find((j) => j.targetCuit === REP_OK)!;
      await db.prisma.operationJob.update({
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
      const artifact = await db.prisma.artifact.create({
        data: {
          jobId: own.id,
          kind: "mis-comprobantes-emitidos-csv",
          path: `${runId}/${own.id}/a.csv`,
          fileName: "a.csv",
          mimeType: "text/csv",
          sizeBytes: 1,
        },
      });
      await db.prisma.operationJob.update({
        where: { id: rep.id },
        data: { status: "RUNNING", step: "OPERATION", attempts: 1 },
      });

      const detail = await gestiones.getGestion(userA, runId);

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

    it("returns null for another accountant's run and for internal runs", async () => {
      const a = await newClient(userA, OWN);
      const theirs = await newClient(userB, "30712345671");
      const mine = await launched(userA, a, [OWN]);
      const foreign = await launched(userB, theirs, ["30712345671"]);
      const internal = await db.prisma.operationRun.create({
        data: { userId: userA, operationType: "verify-credential", params: {} },
      });

      expect(await gestiones.getGestion(userA, mine)).not.toBeNull();
      expect(await gestiones.getGestion(userA, foreign)).toBeNull();
      expect(await gestiones.getGestion(userA, internal.id)).toBeNull();
      expect(await gestiones.getGestion(userA, "not-a-run")).toBeNull();
    });
  });

  describe("constancia de inscripción", () => {
    const REG = "Sistema registral";
    const TODAY = "2026-12-04";
    const constancia = (targets: { clientId: string; cuits: string[] }[], over = {}) => ({
      operation: "constancia-inscripcion",
      targets,
      ...over,
    });

    async function registralClient(userId = userA, cuit = OWN, name = "Cliente") {
      const id = await newClient(userId, cuit, name);
      await db.prisma.client.update({
        where: { id },
        data: { hasRelations: true, relationsSyncedAt: new Date() },
      });
      await db.prisma.clientRepresentee.createMany({
        data: [
          { clientId: id, cuit: REP_OK, name: "Fideicomiso Los Aromos", services: [` ${REG} `] },
          { clientId: id, cuit: REP_NO, name: "Sucesión de Hugo", services: [SERVICE] },
        ],
      });
      return id;
    }

    async function certificate(
      jobId: string,
      clientId: string,
      targetCuit: string,
      over: {
        kind?: "INSCRIPCION" | "OPCION_MONOTRIBUTO";
        validUntil?: string | null;
        verifier?: string | null;
        monotributista?: boolean;
        createdAt?: Date;
      } = {},
    ) {
      const kind = over.kind ?? "INSCRIPCION";
      const artifact = await db.prisma.artifact.create({
        data: {
          jobId,
          kind: `constancia-${kind.toLowerCase()}-pdf`,
          path: `${jobId}/${randomUUID()}.pdf`,
          fileName: `constancia-${kind.toLowerCase()}_${targetCuit}.pdf`,
          mimeType: "application/pdf",
          sizeBytes: 1,
        },
      });
      await db.prisma.registrationCertificate.create({
        data: {
          jobId,
          clientId,
          targetCuit,
          kind,
          validUntil:
            over.validUntil === null
              ? null
              : new Date(`${over.validUntil ?? "2027-01-03"}T00:00:00Z`),
          validFrom: new Date("2026-12-04T00:00:00Z"),
          verifier: over.verifier === undefined ? "483920157264" : over.verifier,
          issuedAt: "10:12:30",
          artifactId: artifact.id,
          monotributista: over.monotributista ?? false,
          ...(over.createdAt ? { createdAt: over.createdAt } : {}),
        },
      });
      return artifact.id;
    }

    /** The persons as the constancia launcher shows them. */
    async function launcherClients() {
      const { loadLauncherFacts } =
        await import("../gestiones/constancia-inscripcion/launcher-facts.ts");
      const list = await gestiones.listGestionClients(userA);
      const facts = await loadLauncherFacts(list, TODAY);
      return list.map((client) => ({
        ...client,
        persons: client.persons.map((person) => {
          const own = facts[client.id]![person.cuit]!;
          return {
            ...person,
            ...own,
            registral: person.gestiones.includes("constancia-inscripcion"),
            monotributista: own.monotributistaWhy !== null,
          };
        }),
      }));
    }

    async function anyJob(clientId: string, cuit: string) {
      const launch = await gestiones.launchGestion(
        userA,
        constancia([{ clientId, cuits: [cuit] }]),
        ok(),
      );
      if (!launch.ok) throw new Error(`setup failed: ${launch.error}`);
      return db.prisma.operationJob.findFirstOrThrow({
        where: { runId: launch.runId, targetCuit: cuit },
      });
    }

    it("launches one run with one job per person holding Sistema registral and enqueues each", async () => {
      const a = await registralClient();
      const enqueue = ok();

      const result = await gestiones.launchGestion(
        userA,
        constancia([{ clientId: a, cuits: [OWN, REP_OK] }]),
        enqueue,
      );

      expect(result).toMatchObject({ ok: true, jobs: 2, notQueued: 0 });
      if (!result.ok) throw new Error("unreachable");
      const stored = await db.prisma.operationRun.findUniqueOrThrow({
        where: { id: result.runId },
        include: { jobs: true },
      });
      expect(stored).toMatchObject({
        userId: userA,
        operationType: "constancia-inscripcion",
        params: {},
      });
      expect(stored.jobs.map((j) => j.targetCuit).sort()).toEqual([OWN, REP_OK].sort());
      expect(enqueue).toHaveBeenCalledTimes(2);
      for (const job of stored.jobs) {
        expect(enqueue).toHaveBeenCalledWith({ jobId: job.id, clientId: a });
      }
    });

    it("refuses a person without the Sistema registral service and writes nothing", async () => {
      const a = await registralClient();
      const before = await counts();
      for (const cuit of [REP_NO, OTHER]) {
        const enqueue = ok();
        expect(
          await gestiones.launchGestion(
            userA,
            constancia([{ clientId: a, cuits: [OWN, cuit] }]),
            enqueue,
          ),
        ).toEqual({
          ok: false,
          error:
            "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.",
        });
        expect(enqueue).not.toHaveBeenCalled();
      }
      expect(await counts()).toEqual(before);
    });

    it("with the relations check off only the own person can be chosen", async () => {
      const a = await registralClient();
      await db.prisma.client.update({ where: { id: a }, data: { hasRelations: false } });
      const before = await counts();

      expect(
        await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [REP_OK] }]), ok()),
      ).toMatchObject({ ok: false });
      expect(await counts()).toEqual(before);
      expect(
        await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [OWN] }]), ok()),
      ).toMatchObject({ ok: true, jobs: 1 });
    });

    it("refuses another accountant's client and rejects kinds and dates per the schema", async () => {
      const mine = await registralClient();
      const theirs = await registralClient(userB, "30712345671", "Otro");
      const before = await counts();
      const cases: [unknown, string][] = [
        [
          constancia([{ clientId: theirs, cuits: ["30712345671"] }]),
          "No encontramos alguno de los clientes elegidos.",
        ],
        [
          constancia([{ clientId: mine, cuits: [OWN] }], { kinds: ["emitidos"] }),
          "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
        ],
        [
          constancia([{ clientId: mine, cuits: [OWN] }], period),
          "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
        ],
        [
          constancia([{ clientId: mine, cuits: [OWN] }], { dateFrom: "basura" }),
          "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
        ],
        [constancia([]), "Elegí al menos un cliente."],
        [
          constancia([{ clientId: mine, cuits: [OWN, OWN] }]),
          "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
        ],
        [
          { operation: "constancia-inscripcion" },
          "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
        ],
      ];
      for (const [raw, error] of cases) {
        const enqueue = ok();
        expect(await gestiones.launchGestion(userA, raw, enqueue)).toEqual({ ok: false, error });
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
        await db.prisma.operationRun.findUniqueOrThrow({ where: { id: result.runId } }),
      ).toMatchObject({
        operationType: "mis-comprobantes",
        params: { kinds: ["emitidos", "recibidos"], ...period },
      });
    });

    it("lists the persons with Sistema registral and the Monotributista pill rule", async () => {
      const marked = await registralClient(userA, OWN, "Marcada");
      await db.prisma.client.update({
        where: { id: marked },
        data: { ivaCondition: "MONOTRIBUTISTA" },
      });
      const fromRun = await registralClient(userA, "30712345671", "Por constancia");
      const none = await registralClient(userA, "27333444559", "Sin nada");
      const job = await anyJob(fromRun, "30712345671");
      // Latest constancia says monotributista for the own person and for REP_OK.
      await certificate(job.id, fromRun, "30712345671", { monotributista: true });
      await certificate(job.id, fromRun, REP_OK, { monotributista: true });
      // An older "true" for REP_NO is overridden by the newest "false".
      await certificate(job.id, fromRun, REP_NO, {
        monotributista: true,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      });
      await certificate(job.id, fromRun, REP_NO, { monotributista: false });

      const list = await launcherClients();
      const person = (clientId: string, cuit: string) =>
        list.find((c) => c.id === clientId)!.persons.find((p) => p.cuit === cuit)!;

      expect(person(marked, OWN)).toMatchObject({
        registral: true,
        monotributista: true,
        monotributistaWhy: "marked",
      });
      // A marking never reaches the represented persons.
      expect(person(marked, REP_OK)).toMatchObject({ registral: true, monotributista: false });
      expect(person(marked, REP_NO)).toMatchObject({ registral: false });
      expect(person(fromRun, "30712345671")).toMatchObject({
        monotributista: true,
        monotributistaWhy: "constancia",
      });
      expect(person(fromRun, REP_OK)).toMatchObject({
        monotributista: true,
        monotributistaWhy: "constancia",
      });
      expect(person(fromRun, REP_NO)).toMatchObject({
        monotributista: false,
        monotributistaWhy: null,
      });
      expect(person(none, "27333444559")).toMatchObject({
        monotributista: false,
        monotributistaWhy: null,
      });
    });

    it("computes each person's constancia from the latest Inscripción (never, vencida, vence pronto, vigente)", async () => {
      const a = await registralClient();
      const job = await anyJob(a, OWN);
      // Latest Inscripción for OWN is vencida; an older one was vigente and must not count.
      await certificate(job.id, a, OWN, {
        validUntil: "2027-06-01",
        createdAt: new Date("2026-01-01T00:00:00Z"),
      });
      await certificate(job.id, a, OWN, { validUntil: "2026-12-03" });
      await certificate(job.id, a, REP_OK, { validUntil: "2026-12-11" });
      // Opción - Monotributo never counts as the constancia.
      await certificate(job.id, a, REP_OK, {
        kind: "OPCION_MONOTRIBUTO",
        validUntil: "2030-01-01",
      });

      const persons = (await launcherClients()).find((c) => c.id === a)!.persons;
      const by = (cuit: string) => persons.find((p) => p.cuit === cuit)!.constancia;

      expect(by(OWN)).toEqual({ status: "expired", validUntil: "2026-12-03", daysLeft: -1 });
      expect(by(REP_OK)).toEqual({ status: "soon", validUntil: "2026-12-11", daysLeft: 7 });
      expect(by(REP_NO)).toEqual({ status: "never", validUntil: null, daysLeft: null });
      await certificate(job.id, a, REP_NO, { validUntil: "2026-12-12" });
      const later = (await launcherClients()).find((c) => c.id === a)!.persons;
      expect(later.find((p) => p.cuit === REP_NO)!.constancia.status).toBe("ok");
    });

    it("takes the vigencia from the Opción when the latest run printed no Inscripción", async () => {
      const a = await registralClient();
      // OWN: an old run printed the Inscripción; the latest one only the Opción (ARCA showed it
      // directly), so the Opción's vigencia is the person's constancia.
      const old = await anyJob(a, OWN);
      await certificate(old.id, a, OWN, {
        validUntil: "2026-12-03",
        createdAt: new Date("2026-11-01T00:00:00Z"),
      });
      const latest = await anyJob(a, OWN);
      await certificate(latest.id, a, OWN, {
        kind: "OPCION_MONOTRIBUTO",
        validUntil: "2027-01-03",
        monotributista: true,
      });
      // REP_OK only ever got the Opción.
      const only = await anyJob(a, REP_OK);
      await certificate(only.id, a, REP_OK, {
        kind: "OPCION_MONOTRIBUTO",
        validUntil: "2026-12-11",
        monotributista: true,
      });

      const persons = (await launcherClients()).find((c) => c.id === a)!.persons;
      const by = (cuit: string) => persons.find((p) => p.cuit === cuit)!;

      expect(by(OWN).constancia).toEqual({ status: "ok", validUntil: "2027-01-03", daysLeft: 30 });
      expect(by(REP_OK).constancia).toEqual({
        status: "soon",
        validUntil: "2026-12-11",
        daysLeft: 7,
      });
      expect(by(OWN).monotributistaWhy).toBe("constancia");
    });

    it("shows the detail with each PDF's vigencia and verificador, and the two notices", async () => {
      const unmarked = await registralClient(userA, OWN, "Sofía Alonso");
      const marked = await registralClient(userA, "30712345671", "Martín Gutiérrez");
      await db.prisma.client.update({
        where: { id: marked },
        data: { ivaCondition: "MONOTRIBUTISTA" },
      });
      const launch = await gestiones.launchGestion(
        userA,
        constancia([
          { clientId: unmarked, cuits: [OWN, REP_OK] },
          { clientId: marked, cuits: ["30712345671"] },
        ]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const jobs = await db.prisma.operationJob.findMany({ where: { runId: launch.runId } });
      const jobOf = (clientId: string, cuit: string) =>
        jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
      for (const job of jobs) {
        await db.prisma.operationJob.update({
          where: { id: job.id },
          data: { status: "SUCCEEDED" },
        });
      }
      const asArca = (job: { id: string }, monotributista: boolean) =>
        db.prisma.operationJob.update({
          where: { id: job.id },
          data: { result: { targetCuit: "x", monotributista, documents: [] } },
        });
      const own = jobOf(unmarked, OWN);
      await asArca(own, true);
      const insId = await certificate(own.id, unmarked, OWN, {
        validUntil: "2027-01-03",
        verifier: "295048117336",
        monotributista: true,
      });
      const opcId = await certificate(own.id, unmarked, OWN, {
        kind: "OPCION_MONOTRIBUTO",
        validUntil: "2027-01-03",
        verifier: "295048117428",
        monotributista: true,
      });
      const rep = jobOf(unmarked, REP_OK);
      await asArca(rep, true);
      await certificate(rep.id, unmarked, REP_OK, {
        verifier: "604815273909",
        monotributista: true,
      });
      const stale = jobOf(marked, "30712345671");
      await asArca(stale, false);
      await certificate(stale.id, marked, "30712345671", {
        verifier: "658102934475",
        monotributista: false,
      });

      const detail = await gestiones.getGestion(userA, launch.runId);

      expect(detail).toMatchObject({
        operationId: "constancia-inscripcion",
        operationLabel: "Descargar constancia de inscripción",
        files: 4,
        state: "completed",
      });
      const view = (clientId: string, cuit: string) =>
        detail!.jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
      expect(view(unmarked, OWN)).toMatchObject({
        notice: "unmarked",
        monotributista: true,
        kinds: [],
      });
      expect(view(unmarked, OWN).documents).toEqual([
        {
          kind: "inscripcion",
          title: "Inscripción",
          state: "done",
          artifactId: insId,
          validUntil: "2027-01-03",
          verifier: "295048117336",
        },
        {
          kind: "opcion-monotributo",
          title: "Opción - Monotributo",
          state: "done",
          artifactId: opcId,
          validUntil: "2027-01-03",
          verifier: "295048117428",
        },
      ]);
      // A represented person has no marking to compare: no notice.
      expect(view(unmarked, REP_OK)).toMatchObject({ notice: null, monotributista: true });
      expect(view(unmarked, REP_OK).documents.map((d) => d.kind)).toEqual(["inscripcion"]);
      expect(view(marked, "30712345671")).toMatchObject({
        notice: "marked",
        monotributista: false,
      });
      expect(JSON.stringify(detail)).not.toContain(`${stale.id}/`);
    });

    it("shows a pending Inscripción for jobs in progress and the codes of failed ones", async () => {
      const a = await registralClient();
      const launch = await gestiones.launchGestion(
        userA,
        constancia([{ clientId: a, cuits: [OWN, REP_OK] }]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const jobs = await db.prisma.operationJob.findMany({ where: { runId: launch.runId } });
      const own = jobs.find((j) => j.targetCuit === OWN)!;
      const rep = jobs.find((j) => j.targetCuit === REP_OK)!;
      await db.prisma.operationJob.update({
        where: { id: own.id },
        data: { status: "RUNNING", step: "OPERATION" },
      });
      await db.prisma.operationJob.update({
        where: { id: rep.id },
        data: {
          status: "FAILED",
          error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
          errorCode: "SERVICE_NOT_ENABLED",
        },
      });

      const detail = await gestiones.getGestion(userA, launch.runId);

      const ownView = detail!.jobs.find((j) => j.id === own.id)!;
      expect(ownView.documents).toEqual([
        {
          kind: "inscripcion",
          title: "Inscripción",
          state: "doing",
          artifactId: null,
          validUntil: null,
          verifier: null,
        },
      ]);
      expect(ownView.notice).toBeNull();
      const repView = detail!.jobs.find((j) => j.id === rep.id)!;
      expect(repView).toMatchObject({
        phase: "fail",
        retryable: false,
        advice: "relations",
        documents: [],
      });
    });

    it("lists the constancia gestión with its label and no period", async () => {
      const a = await registralClient();
      await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [OWN] }]), ok());
      const [item] = await gestiones.listGestiones(userA);
      expect(item).toMatchObject({
        operationId: "constancia-inscripcion",
        operationLabel: "Descargar constancia de inscripción",
        texts: { gets: null, period: null },
      });
    });

    it("leaves a Mis Comprobantes detail exactly as before: no documents, no notice", async () => {
      const a = await newClient(userA, OWN);
      const launch = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const detail = await gestiones.getGestion(userA, launch.runId);
      expect(detail).toMatchObject({
        operationId: "mis-comprobantes",
        kinds: ["emitidos", "recibidos"],
      });
      expect(detail!.jobs[0]).toMatchObject({ documents: [], notice: null, monotributista: false });
      expect(detail!.jobs[0]!.kinds.map((k) => k.state)).toEqual(["wait", "wait"]);
    });

    describe("datos registrales", () => {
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
        const stored = await db.prisma.operationRun.findUniqueOrThrow({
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
        const jobs = await db.prisma.operationJob.findMany({ where: { runId: launch.runId } });
        const jobOf = (clientId: string, cuit: string) =>
          jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
        const done = jobOf(a, OWN);
        await db.prisma.operationJob.update({
          where: { id: done.id },
          data: { status: "SUCCEEDED", result: { targetCuit: OWN } },
        });
        const pdf = await db.prisma.artifact.create({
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
        await db.prisma.operationJob.update({
          where: { id: jobOf(a, REP_OK).id },
          data: { status: "RUNNING", step: "OPERATION" },
        });
        await db.prisma.operationJob.update({
          where: { id: jobOf(b, "30712345671").id },
          data: {
            status: "FAILED",
            error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
            errorCode: "SERVICE_NOT_ENABLED",
          },
        });
        await db.prisma.operationJob.update({
          where: { id: jobOf(b, REP_OK).id },
          data: { status: "FAILED", error: "ARCA mostró otra persona", errorCode: "WRONG_PERSON" },
        });

        const detail = await gestiones.getGestion(userA, launch.runId);

        expect(detail).toMatchObject({
          operationId: "datos-registrales",
          files: 1,
          kinds: [],
          dateFrom: "",
        });
        const view = (clientId: string, cuit: string) =>
          detail!.jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
        expect(view(a, OWN)).toMatchObject({
          phase: "done",
          documents: [],
          kinds: [],
          notice: null,
          monotributista: false,
          report: {
            state: "done",
            artifactId: pdf.id,
            fileName: `resumen_${OWN}_2026-12-10.pdf`,
            sizeBytes: 41_984,
            deleteAfter: "2027-06-11",
          },
        });
        expect(view(a, REP_OK).report).toEqual({
          state: "doing",
          artifactId: null,
          fileName: null,
          sizeBytes: null,
          deleteAfter: null,
        });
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
        const runRow = await db.prisma.operationRun.create({
          data: { userId: userA, operationType: "datos-registrales", params: {} },
        });
        await db.prisma.operationJob.create({
          data: {
            runId: runRow.id,
            clientId: a,
            targetCuit: OWN,
            status: "SUCCEEDED",
            filesDeletedAt: new Date(),
          },
        });
        const detail = await gestiones.getGestion(userA, runRow.id);
        expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1 });
        expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
        expect(detail!.jobs[0]!.report).toMatchObject({ state: "done", artifactId: null });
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

      it("leaves constancia and Mis Comprobantes jobs without a report", async () => {
        const a = await registralClient();
        for (const raw of [
          constancia([{ clientId: a, cuits: [OWN] }]),
          input([{ clientId: a, cuits: [OWN] }]),
        ]) {
          const launch = await gestiones.launchGestion(userA, raw, ok());
          if (!launch.ok) throw new Error("setup failed");
          const detail = await gestiones.getGestion(userA, launch.runId);
          expect(detail!.jobs[0]!.report).toBeNull();
        }
      });
    });
  });

  describe("ccma", () => {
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
      await db.prisma.client.update({
        where: { id },
        data: { hasRelations: true, relationsSyncedAt: new Date() },
      });
      await db.prisma.clientRepresentee.createMany({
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
      const stored = await db.prisma.operationRun.findUniqueOrThrow({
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
      const jobs = await db.prisma.operationJob.findMany({ where: { runId: launch.runId } });
      const done = jobs.find((j) => j.targetCuit === OWN)!;
      const none = jobs.find((j) => j.targetCuit === REP_CCMA)!;
      await db.prisma.operationJob.update({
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
      const pdf = await db.prisma.artifact.create({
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
      const xlsx = await db.prisma.artifact.create({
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
      await db.prisma.operationJob.update({
        where: { id: none.id },
        data: {
          status: "FAILED",
          error: "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo.",
          errorCode: "NO_CCMA",
        },
      });

      const detail = await gestiones.getGestion(userA, launch.runId);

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
      expect(view(OWN)).toMatchObject({ phase: "done", noCcma: false, report: null, kinds: [] });
      expect(view(OWN).ccmaFiles).toEqual([
        {
          output: "xlsx",
          artifactId: xlsx.id,
          fileName: `${base}.xlsx`,
          sizeBytes: 18_432,
          deleteAfter: "2027-06-13",
        },
        {
          output: "pdf",
          artifactId: pdf.id,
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

    it("leaves the other gestiones without CCMA data", async () => {
      const a = await ccmaClient();
      const launch = await gestiones.launchGestion(
        userA,
        input([{ clientId: a, cuits: [OWN] }]),
        ok(),
      );
      if (!launch.ok) throw new Error("setup failed");
      const detail = await gestiones.getGestion(userA, launch.runId);
      expect(detail).toMatchObject({ ccma: null, kinds: ["emitidos", "recibidos"] });
      expect(detail!.jobs[0]).toMatchObject({ noCcma: false, ccmaFiles: [] });
      const [item] = await gestiones.listGestiones(userA);
      expect(item).toMatchObject({
        operationId: "mis-comprobantes",
        texts: { gets: "Emitidos y recibidos" },
      });
    });
  });

  describe("files removed by the retention cleanup", () => {
    async function succeededJob(clientId: string, operation: string, cuit = OWN) {
      const runRow = await db.prisma.operationRun.create({
        data: {
          userId: userA,
          operationType: operation,
          params:
            operation === "mis-comprobantes" ? { ...period, kinds: ["emitidos", "recibidos"] } : {},
        },
      });
      return db.prisma.operationJob.create({
        data: { runId: runRow.id, clientId, targetCuit: cuit, status: "SUCCEEDED" },
      });
    }

    it("flags a Mis Comprobantes job whose files were deleted, with no downloads and no ZIP files", async () => {
      const clientId = await newClient(userA, OWN, "Martín Gutiérrez");
      const job = await succeededJob(clientId, "mis-comprobantes");
      await db.prisma.operationJob.update({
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

      const detail = await gestiones.getGestion(userA, job.runId);

      expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1, state: "completed" });
      expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
      expect(detail!.jobs[0]!.kinds.every((k) => k.csvId === null && k.xlsxId === null)).toBe(true);
    });

    it("keeps the status and vigencia of a constancia job whose PDFs were deleted", async () => {
      const clientId = await newClient(userA, OWN, "Marcelo");
      const job = await succeededJob(clientId, "constancia-inscripcion");
      await db.prisma.operationJob.update({
        where: { id: job.id },
        data: {
          filesDeletedAt: new Date(),
          result: { targetCuit: OWN, monotributista: false, documents: [] },
        },
      });
      await db.prisma.registrationCertificate.create({
        data: {
          jobId: job.id,
          clientId,
          targetCuit: OWN,
          kind: "INSCRIPCION",
          validUntil: new Date("2026-06-16T00:00:00Z"),
          verifier: "402957183610",
          artifactId: null,
          monotributista: false,
        },
      });

      const detail = await gestiones.getGestion(userA, job.runId);

      expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1 });
      expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
      expect(detail!.jobs[0]!.documents).toEqual([
        {
          kind: "inscripcion",
          title: "Inscripción",
          state: "done",
          artifactId: null,
          validUntil: "2026-06-16",
          verifier: "402957183610",
        },
      ]);
    });

    it("does not flag jobs whose files are still there", async () => {
      const clientId = await newClient(userA, OWN, "Cliente");
      const job = await succeededJob(clientId, "mis-comprobantes");
      await db.prisma.artifact.create({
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

      const detail = await gestiones.getGestion(userA, job.runId);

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
      const [job] = await db.prisma.operationJob.findMany({ where: { runId: result.runId } });
      await db.prisma.operationJob.update({
        where: { id: job!.id },
        data: { status: "FAILED", error, errorCode, attempts: 3, finishedAt: new Date() },
      });
      await db.prisma.operationRun.update({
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
      const job = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job).toMatchObject({
        status: "QUEUED",
        step: null,
        attempts: 0,
        error: null,
        errorCode: null,
        finishedAt: null,
      });
      const stored = await db.prisma.operationRun.findUniqueOrThrow({ where: { id: runId } });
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
      expect(
        await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } }),
      ).toMatchObject({ status: "QUEUED", error: null, errorCode: null });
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
        await db.prisma.operationRun.deleteMany({ where: { userId: userA } });
        await db.prisma.client.deleteMany({ where: { userId: userA } });
        const { runId, jobId } = await failedRun("Mensaje cualquiera", code);
        const detail = await gestiones.getGestion(userA, runId);
        const enqueue = ok();
        const result = await gestiones.retryFailedJobs(userA, runId, enqueue);
        const job = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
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
      const job = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(job.status).toBe("FAILED");
    });

    it("does not retry for a client whose clave ARCA rejected", async () => {
      const { runId, jobId, clientId } = await failedRun(
        "ARCA no está respondiendo, se va a reintentar",
      );
      await db.prisma.arcaCredential.update({ where: { clientId }, data: { lastLoginOk: false } });
      const enqueue = ok();

      expect(await gestiones.retryFailedJobs(userA, runId, enqueue)).toMatchObject({ ok: false });
      expect(enqueue).not.toHaveBeenCalled();
      expect(
        (await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } })).status,
      ).toBe("FAILED");
    });

    it("refuses another accountant's run and changes nothing", async () => {
      const { runId, jobId } = await failedRun("ARCA no está respondiendo, se va a reintentar");
      const enqueue = ok();

      const result = await gestiones.retryFailedJobs(userB, runId, enqueue);

      expect(result).toEqual({ ok: false, error: "No encontramos esa gestión." });
      expect(enqueue).not.toHaveBeenCalled();
      expect(
        (await db.prisma.operationJob.findUniqueOrThrow({ where: { id: jobId } })).status,
      ).toBe("FAILED");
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
      const jobs = await db.prisma.operationJob.findMany({
        where: { runId: launch.runId },
        orderBy: { targetCuit: "asc" },
      });
      await db.prisma.operationJob.update({
        where: { id: jobs[0]!.id },
        data: { status: "FAILED", error: "x", errorCode: "ARCA_UNAVAILABLE" },
      });
      await db.prisma.operationJob.update({
        where: { id: jobs[1]!.id },
        data: { status: "FAILED", error: "y", errorCode: "INVALID_CREDENTIALS" },
      });
      const before = await db.prisma.operationJob.findMany({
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
      const after = await db.prisma.operationJob.findMany({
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
