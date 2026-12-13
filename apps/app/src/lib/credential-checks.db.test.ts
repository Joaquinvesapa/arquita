import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { EnqueueOperationJob } from "./credential-checks.ts";

vi.mock("server-only", () => ({}));

/**
 * Integration tests against a real Postgres, like clients.db.test.ts: throw-away users removed in
 * `afterAll` (runs, jobs and clients cascade). Opt in with CLIENTS_DB_TEST=1 and DATABASE_URL.
 * The queue is replaced by a fake `enqueue`: nothing reaches pg-boss or ARCA.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("credential checks (database)", () => {
  const key = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `cc-a-${run}`;
  const userB = `cc-b-${run}`;
  let db: typeof import("@gestion-arca/db");
  let clients: typeof import("./clients.ts");
  let checks: typeof import("./credential-checks.ts");

  async function newClient(userId: string, cuit: string) {
    const result = await clients.createClientForUser(
      userId,
      { name: "Cliente", cuit, ivaCondition: null, clave: "clave-secreta" },
      key,
    );
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    return result.id;
  }

  async function checksOf(clientId: string) {
    return db.prisma.operationJob.findMany({
      where: { clientId, run: { operationType: "verify-credential" } },
      include: { run: true },
    });
  }

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    clients = await import("./clients.ts");
    checks = await import("./credential-checks.ts");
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

  it("creates one internal run with one job and enqueues it keyed by client", async () => {
    const clientId = await newClient(userA, "20284561237");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    const result = await checks.requestCredentialCheck(userA, clientId, enqueue);

    expect(result).toEqual({ ok: true, started: true });
    const jobs = await checksOf(clientId);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      status: "QUEUED",
      attempts: 0,
      targetCuit: "20284561237",
    });
    expect(jobs[0]?.run).toMatchObject({ userId: userA, params: {}, status: "PENDING" });
    expect(enqueue).toHaveBeenCalledExactlyOnceWith({ jobId: jobs[0]?.id, clientId });
    expect(await checks.getActiveCredentialCheck(userA, clientId)).toEqual({
      status: "QUEUED",
      step: null,
      attempts: 0,
      interrupted: false,
    });
  });

  it("concurrent requests start at most one check", async () => {
    const clientId = await newClient(userA, "20123456786");
    const enqueue = vi.fn<EnqueueOperationJob>(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const results = await Promise.all(
      [1, 2, 3].map(() => checks.requestCredentialCheck(userA, clientId, enqueue)),
    );

    expect(results.filter((r) => r.ok && r.started)).toHaveLength(1);
    expect(results.filter((r) => r.ok && !r.started)).toHaveLength(2);
    expect(await checksOf(clientId)).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("a check stuck as active longer than the queue expiration is ignored and closed", async () => {
    const clientId = await newClient(userA, "20111111112");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    await checks.requestCredentialCheck(userA, clientId, enqueue);
    const [stuck] = await checksOf(clientId);
    // pg-boss gave up on it without the handler running: the row never left RUNNING.
    await db.prisma
      .$executeRaw`UPDATE operation_job SET status = 'RUNNING', "updatedAt" = now() - interval '2 hours' WHERE id = ${stuck!.id}`;

    expect(await checks.getActiveCredentialCheck(userA, clientId)).toBeNull();
    expect(await checks.requestCredentialCheck(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: true,
    });
    const closed = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: stuck!.id } });
    expect(closed).toMatchObject({ status: "FAILED", error: "La prueba anterior se interrumpió." });
  });

  it("does not start a second check while one is queued or running", async () => {
    const clientId = await newClient(userA, "27319874564");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());
    await checks.requestCredentialCheck(userA, clientId, enqueue);
    const [job] = await checksOf(clientId);
    await db.prisma.operationJob.update({
      where: { id: job!.id },
      data: { status: "RUNNING", step: "LOGIN", attempts: 1 },
    });

    expect(await checks.requestCredentialCheck(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: false,
    });
    expect(await checksOf(clientId)).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledOnce();

    // Once it finished, a new check can start.
    await db.prisma.operationJob.update({ where: { id: job!.id }, data: { status: "SUCCEEDED" } });
    expect(await checks.getActiveCredentialCheck(userA, clientId)).toBeNull();
    expect(await checks.requestCredentialCheck(userA, clientId, enqueue)).toEqual({
      ok: true,
      started: true,
    });
    expect(await checksOf(clientId)).toHaveLength(2);
  });

  it("refuses another accountant's client and creates nothing", async () => {
    const clientId = await newClient(userB, "20000000060");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.resolve());

    const result = await checks.requestCredentialCheck(userA, clientId, enqueue);

    expect(result).toEqual({ ok: false, notFound: true, error: "No encontramos ese cliente." });
    expect(await checksOf(clientId)).toHaveLength(0);
    expect(enqueue).not.toHaveBeenCalled();
    expect(await checks.getActiveCredentialCheck(userA, clientId)).toBeNull();
  });

  it("marks the check failed when the queue rejects it", async () => {
    const clientId = await newClient(userA, "20000000079");
    const enqueue = vi.fn<EnqueueOperationJob>(() => Promise.reject(new Error("queue down")));

    const result = await checks.requestCredentialCheck(userA, clientId, enqueue);

    expect(result).toEqual({
      ok: false,
      error: "No pudimos iniciar la prueba. Probá de nuevo en unos minutos.",
    });
    const [job] = await checksOf(clientId);
    expect(job).toMatchObject({ status: "FAILED" });
    expect(job?.run.status).toBe("FAILED");
    expect(await checks.getActiveCredentialCheck(userA, clientId)).toBeNull();
  });

  it("getClient exposes the last login error, never the clave", async () => {
    const clientId = await newClient(userA, "30712345671");
    await db.prisma.arcaCredential.update({
      where: { clientId },
      data: { lastLoginError: "CAPTCHA_REQUIRED" },
    });
    const client = await clients.getClient(userA, clientId);
    expect(client?.credential).toMatchObject({ lastLoginError: "CAPTCHA_REQUIRED" });
    expect(JSON.stringify(client)).not.toContain("clave-secreta");
    expect(client?.credential).not.toHaveProperty("passwordCiphertext");
  });
  it("allows one job per client and target CUIT in a run, never a duplicate", async () => {
    const clientId = await newClient(userB, "20111111112");
    const run = await db.prisma.operationRun.create({
      data: {
        userId: userB,
        operationType: "verify-credential",
        params: {},
        jobs: {
          create: [
            { clientId, targetCuit: "20111111112" },
            { clientId, targetCuit: "30999999990" },
          ],
        },
      },
      select: { id: true, jobs: { select: { targetCuit: true } } },
    });
    expect(run.jobs.map((j) => j.targetCuit).sort()).toEqual(["20111111112", "30999999990"]);
    await expect(
      db.prisma.operationJob.create({
        data: { runId: run.id, clientId, targetCuit: "30999999990" },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
