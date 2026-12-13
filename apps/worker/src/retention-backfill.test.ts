import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the backfill statements of the `artifact_retention` migration (the part after its marker)
 * on seeded rows whose deleteAfter is null. Opt in with WORKER_DB_TEST=1 and DATABASE_URL (a
 * scratch database, never the dev one).
 */
const enabled = process.env.WORKER_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const migrations = resolve(import.meta.dirname, "../../../packages/db/prisma/migrations");
function backfillSql(): string {
  const dir = readdirSync(migrations).find((name) => name.endsWith("_artifact_retention"))!;
  const sql = readFileSync(resolve(migrations, dir, "migration.sql"), "utf8");
  return sql.slice(sql.indexOf("-- Backfill"));
}

describe.skipIf(!enabled)("artifact_retention migration backfill (database)", () => {
  const userId = `bf-${randomUUID().slice(0, 8)}`;
  let db: typeof import("@gestion-arca/db");

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: userId } });
  });

  it("gives old files their deleteAfter by kind: created + 183, vigencia + 90, created + 120", async () => {
    await db.prisma.user.create({
      data: { id: userId, name: userId, email: `${userId}@test.invalid`, username: userId },
    });
    const client = await db.prisma.client.create({
      data: { userId, cuit: "20111111112", name: "Cliente" },
    });
    const run = await db.prisma.operationRun.create({
      data: { userId, operationType: "x", params: {} },
    });
    const job = await db.prisma.operationJob.create({
      data: { runId: run.id, clientId: client.id, targetCuit: "20111111112" },
    });
    const create = (kind: string, createdAt: string) =>
      db.prisma.artifact.create({
        data: {
          jobId: job.id,
          kind,
          path: `p/${randomUUID()}`,
          fileName: "f",
          mimeType: "x",
          sizeBytes: 1,
          createdAt: new Date(createdAt),
        },
      });
    const csv = await create("mis-comprobantes-emitidos-csv", "2026-06-01T10:00:00.000Z");
    const xlsx = await create("mis-comprobantes-recibidos-xlsx", "2026-06-01T10:00:00.000Z");
    const withVigencia = await create("constancia-inscripcion-pdf", "2026-12-01T10:00:00.000Z");
    const opcion = await create("constancia-opcion-monotributo-pdf", "2026-12-01T10:00:00.000Z");
    const noVigencia = await create("constancia-inscripcion-pdf", "2026-12-01T10:00:00.000Z");
    const unknown = await create("something-else", "2026-12-01T10:00:00.000Z");
    const certificate = (
      artifactId: string,
      kind: "INSCRIPCION" | "OPCION_MONOTRIBUTO",
      until: string | null,
    ) =>
      db.prisma.registrationCertificate.create({
        data: {
          jobId: job.id,
          clientId: client.id,
          targetCuit: "20111111112",
          kind,
          validUntil: until ? new Date(`${until}T00:00:00.000Z`) : null,
          artifactId,
          monotributista: true,
        },
      });
    await certificate(withVigencia.id, "INSCRIPCION", "2027-01-03");
    await certificate(opcion.id, "OPCION_MONOTRIBUTO", "2027-01-03");
    await certificate(noVigencia.id, "INSCRIPCION", null);

    await db.prisma.$executeRawUnsafe(backfillSql());

    const deleteAfter = async (id: string) =>
      (await db.prisma.artifact.findUniqueOrThrow({ where: { id } })).deleteAfter?.toISOString();
    expect(await deleteAfter(csv.id)).toBe("2026-12-01T10:00:00.000Z");
    expect(await deleteAfter(xlsx.id)).toBe("2026-12-01T10:00:00.000Z");
    expect(await deleteAfter(withVigencia.id)).toBe("2027-04-03T00:00:00.000Z");
    expect(await deleteAfter(opcion.id)).toBe("2027-04-03T00:00:00.000Z");
    expect(await deleteAfter(noVigencia.id)).toBe("2027-03-31T10:00:00.000Z");
    expect(await deleteAfter(unknown.id)).toBeUndefined();
  });
});
