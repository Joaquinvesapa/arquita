import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { EnqueueOperationJob } from "@/lib/credential-checks";

import { CUIT, type ClientName, type gestionPages } from "./gestion-pages.ts";

const BAD_INPUT = "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.";
const NOT_QUEUED = "No pudimos poner el trabajo en la cola. Probá de nuevo.";

export interface LaunchContract {
  operation: string;
  /** What the launcher sends besides the operation and the targets. */
  params: Record<string, unknown>;
  /** The message for a person who cannot be used. */
  badPerson: string;
  /** A change to `params` that the operation refuses, and its message. */
  badParams: { over: Record<string, unknown>; error: string };
  /** What happens with a key the operation does not know. */
  unknownKey: "ignored" | "refused";
}

/**
 * What launching does for every gestión, whatever it asks for: the rows it writes, the jobs it
 * queues and the launches it refuses. Call it inside the describe of the gestión.
 */
export function itLaunchesLikeEveryGestion(
  pages: ReturnType<typeof gestionPages>,
  { operation, params, badPerson, badParams, unknownKey }: LaunchContract,
): void {
  let db: typeof import("@arquita/db");
  let gestiones: typeof import("@/lib/gestiones");

  const target = (client: ClientName, ...cuits: string[]) => ({
    clientId: pages.clientId(client),
    cuits: cuits.length > 0 ? cuits : [CUIT[client]],
  });
  const launch = (
    targets: unknown,
    enqueue: EnqueueOperationJob = vi.fn<EnqueueOperationJob>(() => Promise.resolve()),
    over: Record<string, unknown> = {},
  ) => gestiones.launchGestion(pages.userId, { operation, ...params, targets, ...over }, enqueue);
  const runs = () =>
    db.prisma.operationRun.findMany({
      where: { userId: pages.userId },
      include: { jobs: true },
    });

  beforeAll(async () => {
    db = await import("@arquita/db");
    gestiones = await import("@/lib/gestiones");
  });
  afterEach(async () => {
    await db.prisma.operationRun.deleteMany({ where: { userId: pages.userId } });
  });

  it("writes one run and one job per person, and queues them in the order chosen", async () => {
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    const result = await launch([target("bruno"), target("ana", CUIT.aromos, CUIT.ana)], enqueue);
    const [run, ...others] = await runs();
    expect(others).toEqual([]);
    expect(result).toEqual({ ok: true, runId: run!.id, jobs: 3, notQueued: 0 });
    expect(run).toMatchObject({
      operationType: operation,
      status: "PENDING",
      startedAt: null,
      finishedAt: null,
    });
    expect(run!.params).toEqual(params);
    for (const job of run!.jobs) {
      expect(job).toMatchObject({
        status: "QUEUED",
        step: null,
        attempts: 0,
        error: null,
        errorCode: null,
        result: null,
      });
    }
    const personOf = new Map(run!.jobs.map((job) => [job.id, job.targetCuit]));
    expect(
      enqueue.mock.calls.map(([job]) => [job.clientId, personOf.get(job.jobId), Object.keys(job)]),
    ).toEqual([
      [pages.clientId("bruno"), CUIT.bruno, ["jobId", "clientId"]],
      [pages.clientId("ana"), CUIT.aromos, ["jobId", "clientId"]],
      [pages.clientId("ana"), CUIT.ana, ["jobId", "clientId"]],
    ]);
  });

  it("refuses the persons and clients that cannot run, and writes and queues nothing", async () => {
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    const cases: [unknown, string][] = [
      [[target("ana", CUIT.ana, CUIT.hugo)], badPerson],
      [[target("ana", CUIT.bruno)], badPerson],
      [
        [target("bruno"), target("carla")],
        "Carla Inactiva: Cliente inactivo. Activalo desde su ficha para poder elegirlo.",
      ],
      [
        [target("diego")],
        "Diego Sin Clave: Todavía no tiene clave fiscal. Cargala en su ficha para poder entrar a ARCA.",
      ],
      [
        [target("elsa")],
        "Elsa Rechazada: ARCA rechazó su clave fiscal. Cargá la clave nueva en su ficha.",
      ],
      [
        [{ clientId: "nobody", cuits: [CUIT.ana] }],
        "No encontramos alguno de los clientes elegidos.",
      ],
      [[], "Elegí al menos un cliente."],
      [[{ clientId: pages.clientId("ana"), cuits: [] }], BAD_INPUT],
      [[target("ana", CUIT.ana, CUIT.ana)], BAD_INPUT],
      // Postgres takes no NUL character: it has to be refused before the query.
      [[{ clientId: `${pages.clientId("ana")}\0`, cuits: [CUIT.ana] }], BAD_INPUT],
      [[{ clientId: "\0", cuits: [CUIT.ana] }], BAD_INPUT],
      [[target("ana", `${CUIT.ana}\0`)], badPerson],
      [[target("ana"), target("ana", CUIT.aromos)], BAD_INPUT],
      [
        Array.from({ length: 301 }, (_, i) => ({ clientId: `x${i}`, cuits: [CUIT.ana] })),
        BAD_INPUT,
      ],
      [
        [{ clientId: pages.clientId("ana"), cuits: Array.from({ length: 301 }, (_, i) => `${i}`) }],
        BAD_INPUT,
      ],
      [undefined, BAD_INPUT],
    ];
    for (const [targets, error] of cases) {
      expect(await launch(targets, enqueue)).toEqual({ ok: false, error });
    }
    expect(enqueue).not.toHaveBeenCalled();
    expect(await runs()).toEqual([]);
  });

  it("names the first problem in this order: request, params, choice, owner, client, person", async () => {
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    const foreign = { clientId: "nobody", cuits: [CUIT.ana] };
    const notFound = "No encontramos alguno de los clientes elegidos.";
    const inactive =
      "Carla Inactiva: Cliente inactivo. Activalo desde su ficha para poder elegirlo.";
    const { over, error: params } = badParams;
    const cases: [string, unknown, Record<string, unknown>, string][] = [
      ["bad request, bad params", [{ clientId: "" }], over, BAD_INPUT],
      ["bad request, unknown client", [foreign, { clientId: "x", cuits: "1" }], {}, BAD_INPUT],
      ["bad params, nobody chosen", [], over, params],
      ["bad params, unknown client", [foreign], over, params],
      ["bad params, blocked client", [target("carla")], over, params],
      ["bad params, bad person", [target("ana", CUIT.hugo)], over, params],
      ["repeated client, unknown client", [foreign, foreign], {}, BAD_INPUT],
      [
        "no persons, unknown client",
        [foreign, target("bruno"), { ...foreign, clientId: "y", cuits: [] }],
        {},
        BAD_INPUT,
      ],
      [
        "repeated person, blocked client",
        [target("carla"), target("ana", CUIT.ana, CUIT.ana)],
        {},
        BAD_INPUT,
      ],
      ["blocked client, unknown client", [target("carla"), foreign], {}, notFound],
      ["bad person, unknown client", [target("ana", CUIT.hugo), foreign], {}, notFound],
      ["blocked client and bad person at once", [target("carla", CUIT.hugo)], {}, inactive],
      [
        "blocked client, then bad person",
        [target("carla"), target("ana", CUIT.hugo)],
        {},
        inactive,
      ],
      [
        "bad person, then blocked client",
        [target("ana", CUIT.hugo), target("carla")],
        {},
        badPerson,
      ],
    ];
    const answers: [string, unknown][] = [];
    for (const [name, targets, change] of cases) {
      answers.push([name, await launch(targets, enqueue, change)]);
    }
    expect(answers).toEqual(cases.map(([name, , , error]) => [name, { ok: false, error }]));
    expect(enqueue).not.toHaveBeenCalled();
    expect(await runs()).toEqual([]);
  });

  it("does not use the stored represented persons while the relations check is off", async () => {
    const where = { id: pages.clientId("ana") };
    await db.prisma.client.update({ where, data: { hasRelations: false } });
    try {
      expect(await launch([target("ana", CUIT.aromos)])).toEqual({ ok: false, error: badPerson });
      expect(await launch([target("ana")])).toMatchObject({ ok: true, jobs: 1 });
    } finally {
      await db.prisma.client.update({ where, data: { hasRelations: true } });
    }
  });

  it("marks what the queue did not take as failed, and the run when it took nothing", async () => {
    const some = vi
      .fn<EnqueueOperationJob>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error("down"));
    expect(await launch([target("ana", CUIT.ana, CUIT.aromos)], some)).toMatchObject({
      ok: true,
      jobs: 2,
      notQueued: 1,
    });
    const [partial] = await runs();
    expect(partial!.status).toBe("RUNNING");
    expect(partial!.jobs.find((job) => job.targetCuit === CUIT.aromos)).toMatchObject({
      status: "FAILED",
      error: NOT_QUEUED,
      errorCode: "ENQUEUE_FAILED",
    });
    await db.prisma.operationRun.deleteMany({ where: { userId: pages.userId } });

    const none = vi.fn<EnqueueOperationJob>().mockRejectedValue(new Error("down"));
    expect(await launch([target("ana")], none)).toEqual({ ok: false, error: NOT_QUEUED });
    expect((await runs()).map((run) => run.status)).toEqual(["FAILED"]);
  });

  it(`${unknownKey === "ignored" ? "ignores" : "refuses"} a key it does not know`, async () => {
    const result = await launch([target("ana")], undefined, { surprise: 1 });
    const stored = (await runs()).map((run) => run.params);
    expect({ error: result.ok ? null : result.error, stored }).toEqual(
      unknownKey === "ignored"
        ? { error: null, stored: [params] }
        : { error: BAD_INPUT, stored: [] },
    );
  });
}
