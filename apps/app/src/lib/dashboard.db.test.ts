import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Integration tests against a real Postgres, like gestiones.db.test.ts: throw-away users removed
 * in `afterAll` (clients, runs and jobs cascade). Opt in with CLIENTS_DB_TEST=1 and DATABASE_URL.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const DAY_MS = 86_400_000;

describe.skipIf(!enabled)("getDashboard (database)", () => {
  const key = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `da-a-${run}`;
  const userB = `da-b-${run}`;
  let db: typeof import("@arquita/db");
  let clients: typeof import("./clients.ts");
  let dashboard: typeof import("./dashboard.ts");

  async function newClient(userId: string, cuit: string, lastLoginOk: boolean | null) {
    const result = await clients.createClientForUser(
      userId,
      { name: `Cliente ${cuit}`, cuit, ivaCondition: null, clave: "clave-secreta" },
      key,
    );
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    await db.prisma.arcaCredential.update({
      where: { clientId: result.id },
      data: { lastLoginOk },
    });
    return result.id;
  }

  type JobStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  async function newRun(
    userId: string,
    clientId: string,
    operationType: string,
    status: "PENDING" | "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED",
    jobs: JobStatus[],
    createdAt = new Date(),
  ) {
    const created = await db.prisma.operationRun.create({
      data: {
        userId,
        operationType,
        params: {},
        status,
        createdAt,
        jobs: {
          create: jobs.map((jobStatus, index) => ({
            clientId,
            targetCuit: `2028456123${index}`,
            status: jobStatus,
          })),
        },
      },
    });
    return created.id;
  }

  const ids: Record<string, string> = {};
  const lastMisComprobantes = new Date(Date.now() - 2 * DAY_MS);

  beforeAll(async () => {
    db = await import("@arquita/db");
    clients = await import("./clients.ts");
    dashboard = await import("./dashboard.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
    ids.rejected = await newClient(userA, "20284561237", false);
    ids.untested = await newClient(userA, "30715984326", null);
    ids.confirmed = await newClient(userA, "20331112225", true);
    const inactive = await newClient(userA, "27181234560", false);
    await db.prisma.client.update({ where: { id: inactive }, data: { active: false } });
    const other = await newClient(userB, "20284561237", false);

    await newRun(
      userA,
      ids.confirmed,
      "mis-comprobantes",
      "COMPLETED",
      ["SUCCEEDED", "SUCCEEDED"],
      new Date(Date.now() - 5 * DAY_MS),
    );
    await newRun(
      userA,
      ids.confirmed,
      "mis-comprobantes",
      "COMPLETED",
      ["SUCCEEDED"],
      lastMisComprobantes,
    );
    ids.running = await newRun(userA, ids.confirmed, "ccma", "RUNNING", ["SUCCEEDED", "QUEUED"]);
    ids.partial = await newRun(userA, ids.confirmed, "datos-registrales", "PARTIAL", [
      "SUCCEEDED",
      "FAILED",
    ]);
    await newRun(
      userA,
      ids.confirmed,
      "constancia-inscripcion",
      "FAILED",
      ["FAILED"],
      new Date(Date.now() - 40 * DAY_MS),
    );
    await newRun(userA, ids.confirmed, "verify-credential", "FAILED", ["FAILED"]);
    await newRun(userB, other, "mis-comprobantes", "RUNNING", ["SUCCEEDED", "RUNNING"]);
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

  it("counts only the accountant's own clients, public gestiones and completed jobs", async () => {
    const data = await dashboard.getDashboard(userA);
    expect(data.clients).toBe(4);
    expect(data.gestiones).toBe(5);
    expect(data.completedJobs).toBe(5);
  });

  it("returns the date of the last gestión of each public service", async () => {
    const data = await dashboard.getDashboard(userA);
    expect(data.lastRunAt["mis-comprobantes"]?.getTime()).toBe(lastMisComprobantes.getTime());
    expect(data.lastRunAt.ccma).toBeInstanceOf(Date);
    expect(data.lastRunAt["constancia-inscripcion"]).toBeInstanceOf(Date);
    expect(data.lastRunAt["verify-credential"]).toBeUndefined();
  });

  it("lists the gestiones in progress with their job progress", async () => {
    const data = await dashboard.getDashboard(userA);
    expect(data.running).toEqual([
      {
        id: ids.running,
        operationId: "ccma",
        progress: { total: 2, done: 1, failed: 0, active: 1 },
        queued: false,
      },
    ]);
  });

  it("counts what needs review: active clients' rejected and untested keys, recent failed gestiones", async () => {
    const data = await dashboard.getDashboard(userA);
    expect(data.attention).toEqual({
      rejectedKeys: { count: 1, onlyId: ids.rejected },
      untestedKeys: { count: 1, onlyId: ids.untested },
      failedRuns: { count: 1, onlyId: ids.partial },
    });
  });

  it("is all zeros for an accountant without data", async () => {
    await db.prisma.operationRun.deleteMany({ where: { userId: userB } });
    await db.prisma.client.deleteMany({ where: { userId: userB } });
    const data = await dashboard.getDashboard(userB);
    expect(data).toEqual({
      clients: 0,
      gestiones: 0,
      completedJobs: 0,
      lastRunAt: {},
      running: [],
      attention: {
        rejectedKeys: { count: 0, onlyId: null },
        untestedKeys: { count: 0, onlyId: null },
        failedRuns: { count: 0, onlyId: null },
      },
    });
  });
});
