import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * Integration tests against a real Postgres: a throw-away user removed in `afterAll` (everything
 * cascades). Opt in with WORKER_DB_TEST=1 and DATABASE_URL (a scratch database, never the dev one).
 */
const enabled = process.env.WORKER_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const NOW = new Date("2026-12-04T12:00:00.000Z");
const PAST = new Date("2026-12-01T00:00:00.000Z");
const FUTURE = new Date("2027-03-01T00:00:00.000Z");

describe.skipIf(!enabled)("cleanupExpiredArtifacts (database)", () => {
  const tag = randomUUID().slice(0, 8);
  const userId = `cl-${tag}`;
  let db: typeof import("@gestion-arca/db");
  let cleanup: typeof import("./cleanup.ts");
  let storage: string;
  let outside: string;
  let clientId: string;
  let runId: string;
  let n = 0;
  const logs: string[] = [];

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    cleanup = await import("./cleanup.ts");
    await db.prisma.user.create({
      data: { id: userId, name: userId, email: `${userId}@test.invalid`, username: userId },
    });
    clientId = (
      await db.prisma.client.create({ data: { userId, cuit: "20111111112", name: "Cliente" } })
    ).id;
    runId = (
      await db.prisma.operationRun.create({
        data: { userId, operationType: "constancia-inscripcion", params: {} },
      })
    ).id;
  });

  beforeEach(async () => {
    storage = await mkdtemp(join(tmpdir(), "arca-cleanup-"));
    outside = await mkdtemp(join(tmpdir(), "arca-outside-"));
    logs.length = 0;
  });

  afterEach(async () => {
    await rm(storage, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: userId } });
  });

  const run = (extra: { batchSize?: number } = {}) =>
    cleanup.cleanupExpiredArtifacts({
      storageDir: storage,
      now: NOW,
      log: (message) => logs.push(message),
      ...extra,
    });

  async function newJob() {
    return db.prisma.operationJob.create({
      data: {
        runId,
        clientId,
        targetCuit: `2${String(n++).padStart(10, "0")}`,
        status: "SUCCEEDED",
      },
    });
  }

  async function newArtifact(
    jobId: string,
    deleteAfter: Date | null,
    options: { path?: string; write?: boolean } = {},
  ) {
    const path = options.path ?? join(runId, jobId, `f-${n++}.pdf`);
    if (options.write !== false) {
      await mkdir(join(storage, runId, jobId), { recursive: true });
      await writeFile(join(storage, path), "pdf");
    }
    return db.prisma.artifact.create({
      data: {
        jobId,
        kind: "constancia-inscripcion-pdf",
        path,
        fileName: "f.pdf",
        mimeType: "application/pdf",
        sizeBytes: 3,
        deleteAfter,
      },
    });
  }

  const exists = (id: string) => db.prisma.artifact.count({ where: { id } });

  it("deletes the file and the row of due artifacts and marks the job", async () => {
    const job = await newJob();
    const due = await newArtifact(job.id, PAST);

    const result = await run();

    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(existsSync(join(storage, due.path))).toBe(false);
    expect(await exists(due.id)).toBe(0);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.filesDeletedAt).toEqual(NOW);
    expect(stored.status).toBe("SUCCEEDED");
  });

  it("keeps artifacts that are not due, or have no deleteAfter, with their files", async () => {
    const job = await newJob();
    const later = await newArtifact(job.id, FUTURE);
    const never = await newArtifact(job.id, null);

    await run();

    for (const artifact of [later, never]) {
      expect(existsSync(join(storage, artifact.path))).toBe(true);
      expect(await exists(artifact.id)).toBe(1);
    }
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.filesDeletedAt).toBeNull();
  });

  it("marks the job only once none of its files is left", async () => {
    const job = await newJob();
    await newArtifact(job.id, PAST);
    const kept = await newArtifact(job.id, FUTURE);

    await run();

    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.filesDeletedAt).toBeNull();
    expect(await exists(kept.id)).toBe(1);
  });

  it("keeps the certificate with a null artifactId", async () => {
    const job = await newJob();
    const due = await newArtifact(job.id, PAST);
    const certificate = await db.prisma.registrationCertificate.create({
      data: {
        jobId: job.id,
        clientId,
        targetCuit: job.targetCuit,
        kind: "INSCRIPCION",
        validFrom: new Date("2026-10-01T00:00:00.000Z"),
        validUntil: new Date("2026-10-31T00:00:00.000Z"),
        verifier: "123456789",
        artifactId: due.id,
        monotributista: false,
      },
    });

    await run();

    const stored = await db.prisma.registrationCertificate.findUniqueOrThrow({
      where: { id: certificate.id },
    });
    expect(stored.artifactId).toBeNull();
    expect(stored.verifier).toBe("123456789");
    expect(stored.validUntil?.toISOString()).toBe("2026-10-31T00:00:00.000Z");
  });

  it("tolerates a missing file: the row is still deleted", async () => {
    const job = await newJob();
    const due = await newArtifact(job.id, PAST, { write: false });

    await run();

    expect(await exists(due.id)).toBe(0);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.filesDeletedAt).toEqual(NOW);
  });

  it("refuses a path outside STORAGE_DIR: file untouched, row kept, logged by count only", async () => {
    const job = await newJob();
    const victim = join(outside, "victim.pdf");
    await writeFile(victim, "precious");
    const due = await newArtifact(job.id, PAST, {
      path: `../${victim.split("/").slice(-2).join("/")}`,
      write: false,
    });

    const result = await run();

    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(existsSync(victim)).toBe(true);
    expect(await exists(due.id)).toBe(1);
    const stored = await db.prisma.operationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored.filesDeletedAt).toBeNull();
    expect(logs.join("\n")).not.toContain("victim");
    expect(logs.join("\n")).not.toContain(job.targetCuit);
  });

  it("processes more artifacts than one batch", async () => {
    const job = await newJob();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await newArtifact(job.id, PAST)).id);

    await run({ batchSize: 2 });

    expect(await db.prisma.artifact.count({ where: { id: { in: ids } } })).toBe(0);
  });

  it("is idempotent: a second run deletes nothing more", async () => {
    const job = await newJob();
    await newArtifact(job.id, PAST);
    await run();
    const second = await run();
    expect(second.deleted).toBe(0);
  });

  it("logs counts only", async () => {
    const job = await newJob();
    await newArtifact(job.id, PAST);
    await run();
    expect(logs.join("\n")).toMatch(/cleanup: deleted=\d+ skipped=\d+ failed=\d+/);
  });

  it("never deletes outside STORAGE_DIR through a symlinked directory", async () => {
    const job = await newJob();
    await mkdir(join(outside, "d"), { recursive: true });
    const victim = join(outside, "d", "victim.pdf");
    await writeFile(victim, "precious");
    await mkdir(join(storage, runId), { recursive: true });
    await symlink(join(outside, "d"), join(storage, runId, "jdir"));
    const due = await newArtifact(job.id, PAST, { path: `${runId}/jdir/victim.pdf`, write: false });
    const result = await run();
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    expect(existsSync(victim)).toBe(true);
    expect(await exists(due.id)).toBe(1);
  });

  it("removes only the link when the stored file is a symlink", async () => {
    const job = await newJob();
    const victim = join(outside, "v2.pdf");
    await writeFile(victim, "precious");
    await mkdir(join(storage, runId), { recursive: true });
    await symlink(victim, join(storage, runId, "l.pdf"));
    await newArtifact(job.id, PAST, { path: `${runId}/l.pdf`, write: false });
    await run();
    expect(existsSync(victim)).toBe(true);
  });
});
