import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { EnqueueOperationJob } from "./credential-checks.ts";

vi.mock("server-only", () => ({}));

/**
 * Integration tests against a real Postgres, like credential-checks.db.test.ts: throw-away users
 * removed in `afterAll` (runs, jobs, clients and representees cascade). Opt in with
 * CLIENTS_DB_TEST=1 and DATABASE_URL. The queue is a fake `enqueue`: nothing reaches pg-boss or ARCA.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("relations sync (database)", () => {
  const key = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `rs-a-${run}`;
  const userB = `rs-b-${run}`;
  let db: typeof import("@gestion-arca/db");
  let clients: typeof import("./clients.ts");
  let sync: typeof import("./relations-sync.ts");

  async function newClient(userId: string, cuit: string, hasRelations = true) {
    const result = await clients.createClientForUser(
      userId,
      { name: "Cliente", cuit, ivaCondition: null, clave: "clave-secreta", hasRelations },
      key,
    );
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    return result.id;
  }

  async function syncsOf(clientId: string) {
    return db.prisma.operationJob.findMany({
      where: { clientId, run: { operationType: "sync-relations" } },
      include: { run: true },
    });
  }

  async function allJobsOf(clientId: string) {
    return db.prisma.operationJob.findMany({ where: { clientId } });
  }

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    clients = await import("./clients.ts");
    sync = await import("./relations-sync.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

  it("creates one internal sync-relations run with one job on the client's CUIT and enqueues it", async () => {
    const clientId = await newClient(userA, "20284561237");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    const result = await sync.requestRelationsSync(userA, clientId, enqueue);

    expect(result).toEqual({ ok: true, started: true });
    const jobs = await syncsOf(clientId);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ status: "QUEUED", attempts: 0, targetCuit: "20284561237" });
    expect(jobs[0]?.run).toMatchObject({ userId: userA, params: {}, status: "PENDING" });
    expect(enqueue).toHaveBeenCalledExactlyOnceWith({ jobId: jobs[0]?.id, clientId });
    expect(await sync.getActiveRelationsSync(userA, clientId)).toEqual({
      status: "QUEUED",
      step: null,
      attempts: 0,
      interrupted: false,
    });
  });

  it("concurrent requests start at most one sync", async () => {
    const clientId = await newClient(userA, "20123456786");
    const enqueue = vi.fn<EnqueueOperationJob>(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const results = await Promise.all(
      [1, 2, 3].map(() => sync.requestRelationsSync(userA, clientId, enqueue)),
    );

    expect(results.filter((r) => r.ok && r.started)).toHaveLength(1);
    expect(results.filter((r) => r.ok && !r.started)).toHaveLength(2);
    expect(await syncsOf(clientId)).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("does not start a second sync while one is queued or running, and can again after it ends", async () => {
    const clientId = await newClient(userA, "27319874564");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    await sync.requestRelationsSync(userA, clientId, enqueue);
    const [job] = await syncsOf(clientId);
    await db.prisma.operationJob.update({
      where: { id: job!.id },
      data: { status: "RUNNING", step: "OPERATION", attempts: 1 },
    });

    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: false,
    });
    expect(await syncsOf(clientId)).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledOnce();
    expect(await sync.getActiveRelationsSync(userA, clientId)).toMatchObject({
      status: "RUNNING",
      step: "OPERATION",
    });

    await db.prisma.operationJob.update({ where: { id: job!.id }, data: { status: "SUCCEEDED" } });
    expect(await sync.getActiveRelationsSync(userA, clientId)).toBeNull();
    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: true,
    });
    expect(await syncsOf(clientId)).toHaveLength(2);
  });

  it("a verify-credential check does not count as an active sync", async () => {
    const clientId = await newClient(userA, "20111111112");
    await db.prisma.operationRun.create({
      data: {
        userId: userA,
        operationType: "verify-credential",
        params: {},
        jobs: { create: { clientId, targetCuit: "20111111112" } },
      },
    });
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    expect(await sync.getActiveRelationsSync(userA, clientId)).toBeNull();
    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: true,
    });
  });

  it("a sync stuck as active longer than the queue expiration is ignored and closed", async () => {
    const clientId = await newClient(userA, "20000000125");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    await sync.requestRelationsSync(userA, clientId, enqueue);
    const [stuck] = await syncsOf(clientId);
    await db.prisma
      .$executeRaw`UPDATE operation_job SET status = 'RUNNING', "updatedAt" = now() - interval '2 hours' WHERE id = ${stuck!.id}`;

    expect(await sync.getActiveRelationsSync(userA, clientId)).toBeNull();
    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: true,
    });
    const closed = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: stuck!.id } });
    expect(closed).toMatchObject({
      status: "FAILED",
      error: "La lectura anterior se interrumpió.",
    });
  });

  it("refuses another accountant's client and creates nothing", async () => {
    const clientId = await newClient(userB, "20000000060");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    const result = await sync.requestRelationsSync(userA, clientId, enqueue);

    expect(result).toEqual({ ok: false, notFound: true, error: "No encontramos ese cliente." });
    expect(await allJobsOf(clientId)).toHaveLength(0);
    expect(enqueue).not.toHaveBeenCalled();
    expect(await sync.getActiveRelationsSync(userA, clientId)).toBeNull();
  });

  it("refuses a missing client and a malformed id", async () => {
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    for (const id of [randomUUID(), "no-es-uuid", "x' OR 1=1"]) {
      expect(await sync.requestRelationsSync(userA, id, enqueue)).toEqual({
        ok: false,
        notFound: true,
        error: "No encontramos ese cliente.",
      });
    }
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses a client without the relations check and creates nothing", async () => {
    const clientId = await newClient(userA, "20000000079", false);
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: false,
      error: "Este cliente no tiene relaciones marcadas.",
    });
    expect(await allJobsOf(clientId)).toHaveLength(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses a client whose clave ARCA rejected and creates nothing", async () => {
    const clientId = await newClient(userA, "20000000087");
    await db.prisma.arcaCredential.update({ where: { clientId }, data: { lastLoginOk: false } });
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: false,
      error:
        "ARCA rechazó la clave fiscal guardada. Cargá la clave nueva para leer las relaciones.",
    });
    expect(await allJobsOf(clientId)).toHaveLength(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses a client without a stored clave", async () => {
    const clientId = await newClient(userA, "20000000095");
    await db.prisma.arcaCredential.delete({ where: { clientId } });
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    expect(await sync.requestRelationsSync(userA, clientId, enqueue)).toEqual({
      ok: false,
      error: "Este cliente no tiene clave fiscal cargada.",
    });
    expect(await allJobsOf(clientId)).toHaveLength(0);
  });

  it("marks the sync failed when the queue rejects it", async () => {
    const clientId = await newClient(userA, "20000000109");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.reject(new Error("queue down")));

    const result = await sync.requestRelationsSync(userA, clientId, enqueue);

    expect(result).toEqual({
      ok: false,
      error: "No pudimos iniciar la lectura. Probá de nuevo en unos minutos.",
    });
    const [job] = await syncsOf(clientId);
    expect(job).toMatchObject({ status: "FAILED" });
    expect(job?.run.status).toBe("FAILED");
    expect(await sync.getActiveRelationsSync(userA, clientId)).toBeNull();
  });

  it("reads the representees and the active sync of the accountant's own client", async () => {
    const clientId = await newClient(userA, "20000000117");
    await db.prisma.clientRepresentee.createMany({
      data: [
        { clientId, cuit: "30715849302", name: "Fideicomiso", services: ["Mis Comprobantes"] },
        { clientId, cuit: "20076543215", name: null, services: [] },
      ],
    });
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    await sync.requestRelationsSync(userA, clientId, enqueue);

    const read = await sync.getClientRelations(userA, clientId);

    expect(read?.activeSync).toMatchObject({ status: "QUEUED" });
    expect(read?.representees).toEqual(
      expect.arrayContaining([
        { cuit: "30715849302", name: "Fideicomiso", services: ["Mis Comprobantes"] },
        { cuit: "20076543215", name: null, services: [] },
      ]),
    );
    expect(read?.representees).toHaveLength(2);
  });

  it("returns nothing of another accountant's client", async () => {
    const clientId = await newClient(userB, "20000000125");
    await db.prisma.clientRepresentee.create({
      data: { clientId, cuit: "30715849302", name: "Secreto", services: [] },
    });

    expect(await sync.getClientRelations(userA, clientId)).toBeNull();
    expect(await sync.getClientRelations(userA, "no-es-uuid")).toBeNull();
    expect(await sync.getClientRelations(userA, randomUUID())).toBeNull();
  });

  it("never exposes the clave or its ciphertext", async () => {
    const clientId = await newClient(userA, "20000000133");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    const started = await sync.requestRelationsSync(userA, clientId, enqueue);
    const dump = JSON.stringify({ started, read: await sync.getClientRelations(userA, clientId) });
    expect(dump).not.toContain("clave-secreta");
    expect(dump).not.toContain("passwordCiphertext");
    expect(dump).not.toContain("v1.");
  });
});
