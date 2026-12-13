import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Integration tests against a real Postgres: a throw-away user removed in `afterAll` (everything
 * cascades). Opt in with WORKER_DB_TEST=1 and DATABASE_URL (a scratch database, never the dev one).
 */
const enabled = process.env.WORKER_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const pdf = (path: string) => ({
  kind: "constancia",
  path,
  fileName: path.split("/").at(-1)!,
  mimeType: "application/pdf",
  sizeBytes: 10,
});

const DELETE_AFTER = new Date("2027-04-03T00:00:00.000Z");
const storedPdf = (path: string) => ({ ...pdf(path), deleteAfter: DELETE_AFTER });

describe.skipIf(!enabled)("commitJobSuccess (database)", () => {
  const tag = randomUUID().slice(0, 8);
  const userId = `rj-${tag}`;
  let db: typeof import("@gestion-arca/db");
  let runJob: typeof import("./run-job.ts");
  let clientId: string;
  let runId: string;
  let n = 0;

  async function newJob(operationType: string) {
    const run = await db.prisma.operationRun.create({
      data: { userId, operationType, params: {} },
    });
    runId = run.id;
    const job = await db.prisma.operationJob.create({
      data: { runId, clientId, targetCuit: "20111111112", status: "RUNNING" },
    });
    return { id: job.id, clientId, targetCuit: job.targetCuit };
  }

  const result = (...paths: string[]) => ({
    targetCuit: "20111111112",
    monotributista: true,
    documents: paths.map((path, i) => ({
      tipo: i === 0 ? "inscripcion" : "opcion-monotributo",
      validFrom: "2026-12-01",
      validUntil: "2027-03-01",
      verifier: null,
      issuedAt: "10:20:30",
      file: pdf(path),
    })),
  });

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    runJob = await import("./run-job.ts");
    await db.prisma.user.create({
      data: { id: userId, name: userId, email: `${userId}@test.invalid`, username: userId },
    });
    clientId = (
      await db.prisma.client.create({
        data: { userId, cuit: "20111111112", name: "Cliente" },
      })
    ).id;
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: userId } });
  });

  it("stores artifacts, certificates and the success together", async () => {
    const job = await newJob("constancia-inscripcion");
    const a = `r/${job.id}/a-${n++}.pdf`;
    const b = `r/${job.id}/b-${n++}.pdf`;
    await runJob.commitJobSuccess({
      job,
      operationType: "constancia-inscripcion",
      result: result(a, b),
      saved: [storedPdf(a), storedPdf(b)],
    });
    const rows = await db.prisma.registrationCertificate.findMany({
      where: { jobId: job.id },
      include: { artifact: true },
      orderBy: { kind: "asc" },
    });
    expect(rows.map((r) => [r.kind, r.artifact?.path, r.monotributista])).toEqual([
      ["INSCRIPCION", a, true],
      ["OPCION_MONOTRIBUTO", b, true],
    ]);
    expect(rows[0]!.validUntil?.toISOString()).toBe("2027-03-01T00:00:00.000Z");
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.status).toBe("SUCCEEDED");
    expect(stored.filesDeletedAt).toBeNull();
    const artifacts = await db.prisma.artifact.findMany({ where: { jobId: job.id } });
    expect(artifacts.map((artifact) => artifact.deleteAfter)).toEqual([DELETE_AFTER, DELETE_AFTER]);
  });

  it("leaves no artifacts, certificates or success when the result is invalid", async () => {
    const job = await newJob("constancia-inscripcion");
    const a = `r/${job.id}/a-${n++}.pdf`;
    await expect(
      runJob.commitJobSuccess({
        job,
        operationType: "constancia-inscripcion",
        result: { ...result(a), monotributista: "yes" },
        saved: [storedPdf(a)],
      }),
    ).rejects.toThrow(/./);
    expect(await db.prisma.artifact.count({ where: { jobId: job.id } })).toBe(0);
    expect(await db.prisma.registrationCertificate.count({ where: { jobId: job.id } })).toBe(0);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.status).toBe("RUNNING");
  });

  it("rolls the artifacts back when the certificate insert fails", async () => {
    const job = await newJob("constancia-inscripcion");
    const a = `r/${job.id}/a-${n++}.pdf`;
    // Two documents on one artifact violate the unique artifactId at insert time.
    const dup = result(a, a);
    await expect(
      runJob.commitJobSuccess({
        job,
        operationType: "constancia-inscripcion",
        result: dup,
        saved: [storedPdf(a)],
      }),
    ).rejects.toThrow(/./);
    expect(await db.prisma.artifact.count({ where: { jobId: job.id } })).toBe(0);
    expect(await db.prisma.registrationCertificate.count({ where: { jobId: job.id } })).toBe(0);
  });

  it("stores only artifacts for other operations", async () => {
    const job = await newJob("mis-comprobantes");
    const a = `r/${job.id}/a-${n++}.pdf`;
    await runJob.commitJobSuccess({
      job,
      operationType: "mis-comprobantes",
      result: { anything: true },
      saved: [storedPdf(a)],
    });
    expect(await db.prisma.artifact.count({ where: { jobId: job.id } })).toBe(1);
    expect(await db.prisma.registrationCertificate.count({ where: { jobId: job.id } })).toBe(0);
  });

  it("keeps the calendar day of DATE columns whatever the TZ", async () => {
    const job = await newJob("constancia-inscripcion");
    const a = `r/${job.id}/d-${n++}.pdf`;
    await runJob.commitJobSuccess({
      job,
      operationType: "constancia-inscripcion",
      saved: [storedPdf(a)],
      result: {
        targetCuit: job.targetCuit,
        monotributista: false,
        documents: [
          {
            tipo: "inscripcion",
            validFrom: "2026-12-04",
            validUntil: "2027-01-03",
            verifier: "1",
            issuedAt: null,
            file: pdf(a),
          },
        ],
      },
    });
    const raw = await db.prisma.$queryRawUnsafe<Array<{ u: string }>>(
      `SELECT "validUntil"::text u FROM "registrationCertificates" WHERE "jobId"=$1`,
      job.id,
    );
    expect(raw).toEqual([{ u: "2027-01-03" }]);
  });

  it("syncs relations and the job together for sync-relations", async () => {
    await db.prisma.clientRepresentee.create({
      data: { clientId, cuit: "20999999990", name: "Old", services: [] },
    });
    await db.prisma.clientRepresentee.create({
      data: { clientId, cuit: "20888888880", name: "Keep", services: [] },
    });
    const job = await newJob("sync-relations");
    const syncResult = {
      loginCuit: "20111111112",
      representees: [
        { cuit: "20888888880", name: null, services: ["Sistema Registral"] },
        { cuit: "20777777770", name: "New", services: [] },
      ],
    };
    await runJob.commitJobSuccess({
      job,
      operationType: "sync-relations",
      result: syncResult,
      saved: [],
    });
    const reps = await db.prisma.clientRepresentee.findMany({
      where: { clientId },
      orderBy: { cuit: "asc" },
    });
    expect(reps.map((r) => [r.cuit, r.name])).toEqual([
      ["20777777770", "New"],
      ["20888888880", "Keep"],
    ]);
    const c = await db.prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect([c.relationsSyncError, c.relationsSyncedAt !== null]).toEqual([null, true]);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.status).toBe("SUCCEEDED");
  });

  it("writes nothing for a malformed sync-relations result", async () => {
    const job = await newJob("sync-relations");
    await expect(
      runJob.commitJobSuccess({
        job,
        operationType: "sync-relations",
        result: { loginCuit: "x", representees: [{ cuit: "1" }] },
        saved: [storedPdf(`r/${job.id}/z`)],
      }),
    ).rejects.toThrow(/representees/);
    expect(await db.prisma.artifact.count({ where: { jobId: job.id } })).toBe(0);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.status).toBe("RUNNING");
  });

  it("keeps a certificate (artifactId null) when its artifact goes, and cascades with the job", async () => {
    const job = await newJob("constancia-inscripcion");
    const a = `r/${job.id}/c-${n++}.pdf`;
    const b = `r/${job.id}/c-${n++}.pdf`;
    await runJob.commitJobSuccess({
      job,
      operationType: "constancia-inscripcion",
      saved: [storedPdf(a), storedPdf(b)],
      result: result(a, b),
    });
    const art = await db.prisma.artifact.findFirstOrThrow({ where: { path: b } });
    await db.prisma.artifact.delete({ where: { id: art.id } });
    const kept = await db.prisma.registrationCertificate.findMany({
      where: { jobId: job.id },
      orderBy: { kind: "asc" },
    });
    expect(kept.map((c) => [c.kind, c.artifactId === null])).toEqual([
      ["INSCRIPCION", false],
      ["OPCION_MONOTRIBUTO", true],
    ]);
    await db.prisma.operationJob.delete({ where: { id: job.id } });
    expect(await db.prisma.registrationCertificate.count({ where: { jobId: job.id } })).toBe(0);
  });
});
