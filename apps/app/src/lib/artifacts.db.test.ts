import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** Ownership of artifacts against a real Postgres. Opt in with CLIENTS_DB_TEST=1 and DATABASE_URL. */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("artifact ownership (database)", () => {
  const run = randomUUID().slice(0, 8);
  const userA = `ar-a-${run}`;
  const userB = `ar-b-${run}`;
  let db: typeof import("@gestion-arca/db");
  let artifacts: typeof import("./artifacts.ts");
  let mine: {
    runId: string;
    artifactId: string;
    internalArtifactId: string;
    internalRunId: string;
  };

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    artifacts = await import("./artifacts.ts");
    const clients = await import("./clients.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
    const created = await clients.createClientForUser(
      userA,
      { name: "Cliente", cuit: "20284561237", ivaCondition: null, clave: "x-clave-secreta" },
      randomBytes(32),
    );
    if (!created.ok) throw new Error("setup failed");
    async function runWithArtifact(
      operationType: string,
      fileName: string,
      status: "SUCCEEDED" | "QUEUED" = "SUCCEEDED",
    ) {
      const r = await db.prisma.operationRun.create({
        data: {
          userId: userA,
          operationType,
          params: {},
          jobs: {
            create: { clientId: created.ok ? created.id : "", targetCuit: "20284561237", status },
          },
        },
        include: { jobs: true },
      });
      const a = await db.prisma.artifact.create({
        data: {
          jobId: r.jobs[0]!.id,
          kind: "k",
          path: `${r.id}/${r.jobs[0]!.id}/${fileName}`,
          fileName,
          mimeType: "text/csv",
          sizeBytes: 3,
        },
      });
      return { runId: r.id, artifactId: a.id };
    }
    const own = await runWithArtifact("mis-comprobantes", "a.csv");
    const internal = await runWithArtifact("verify-credential", "i.csv");
    mine = {
      runId: own.runId,
      artifactId: own.artifactId,
      internalArtifactId: internal.artifactId,
      internalRunId: internal.runId,
    };
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

  it("returns the artifact to its owner only", async () => {
    expect(await artifacts.getOwnedArtifact(userA, mine.artifactId)).toMatchObject({
      id: mine.artifactId,
      fileName: "a.csv",
      mimeType: "text/csv",
    });
    expect(await artifacts.getOwnedArtifact(userB, mine.artifactId)).toBeNull();
    expect(await artifacts.getOwnedArtifact(userA, "nope")).toBeNull();
    // An internal operation's file is never a download.
    expect(await artifacts.getOwnedArtifact(userA, mine.internalArtifactId)).toBeNull();
  });

  it("lists a run's files for its owner only, and never for an internal run", async () => {
    expect((await artifacts.listRunArtifacts(userA, mine.runId))?.map((f) => f.fileName)).toEqual([
      "a.csv",
    ]);
    expect(await artifacts.listRunArtifacts(userB, mine.runId)).toBeNull();
    expect(await artifacts.listRunArtifacts(userA, mine.internalRunId)).toBeNull();
    expect(await artifacts.listRunArtifacts(userA, "nope")).toBeNull();
  });
});
