import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Constancias of a client against a real Postgres: throw-away users removed in `afterAll`
 * (clients, runs, jobs, artifacts and certificates cascade). Opt in with CLIENTS_DB_TEST=1
 * and DATABASE_URL.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const OWN = "20284561237";
const REP = "30715984326";

function dayFromToday(days: number): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days));
}

describe.skipIf(!enabled)("client constancias (database)", () => {
  const run = randomUUID().slice(0, 8);
  const userA = `co-a-${run}`;
  const userB = `co-b-${run}`;
  let db: typeof import("@gestion-arca/db");
  let constancias: typeof import("./constancias.ts");
  let clientId = "";
  let jobId = "";

  async function addCertificate(over: {
    targetCuit: string;
    kind?: "INSCRIPCION" | "OPCION_MONOTRIBUTO";
    validUntil: Date | null;
    monotributista?: boolean;
    createdAt?: Date;
    fileName?: string;
  }) {
    const artifact = await db.prisma.artifact.create({
      data: {
        jobId,
        kind: "constancia-inscripcion",
        path: `${run}/${randomUUID()}.pdf`,
        fileName: over.fileName ?? "constancia.pdf",
        mimeType: "application/pdf",
        sizeBytes: 10,
      },
    });
    return db.prisma.registrationCertificate.create({
      data: {
        jobId,
        clientId,
        targetCuit: over.targetCuit,
        kind: over.kind ?? "INSCRIPCION",
        validUntil: over.validUntil,
        verifier: "840216395027",
        monotributista: over.monotributista ?? false,
        artifactId: artifact.id,
        ...(over.createdAt ? { createdAt: over.createdAt } : {}),
      },
    });
  }

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    constancias = await import("./constancias.ts");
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
      {
        name: "Marcelo",
        cuit: OWN,
        ivaCondition: "MONOTRIBUTISTA",
        clave: "clave-secreta",
        hasRelations: true,
      },
      randomBytes(32),
    );
    if (!created.ok) throw new Error("setup failed");
    clientId = created.id;
    await db.prisma.clientRepresentee.create({
      data: { clientId, cuit: REP, name: "Sucesión", services: ["Sistema Registral"] },
    });
    const runRow = await db.prisma.operationRun.create({
      data: {
        userId: userA,
        operationType: "constancia-inscripcion",
        params: {},
        jobs: { create: { clientId, targetCuit: OWN, status: "SUCCEEDED" } },
      },
      include: { jobs: true },
    });
    jobId = runRow.jobs[0]!.id;
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

  it("shows Nunca descargada for a client without certificates", async () => {
    const view = await constancias.getClientConstancias(userA, clientId);
    expect(view?.people.map((p) => [p.cuit, p.state])).toEqual([
      [OWN, "nunca"],
      [REP, "nunca"],
    ]);
  });

  it("picks the latest certificate per person and exposes its artifact", async () => {
    await addCertificate({
      targetCuit: OWN,
      validUntil: dayFromToday(-30),
      createdAt: new Date("2026-01-01T12:00:00Z"),
      fileName: "vieja.pdf",
    });
    const latest = await addCertificate({
      targetCuit: OWN,
      validUntil: dayFromToday(7),
      monotributista: true,
      fileName: "nueva.pdf",
    });
    await addCertificate({
      targetCuit: OWN,
      kind: "OPCION_MONOTRIBUTO",
      validUntil: dayFromToday(7),
      monotributista: true,
      fileName: "opcion.pdf",
    });
    await addCertificate({ targetCuit: REP, validUntil: dayFromToday(8) });

    const view = await constancias.getClientConstancias(userA, clientId);
    const own = view!.people[0]!;
    expect(own.state).toBe("vence-pronto");
    expect(own.daysLeft).toBe(7);
    expect(own.docs.map((d) => [d.kind, d.fileName])).toEqual([
      ["INSCRIPCION", "nueva.pdf"],
      ["OPCION_MONOTRIBUTO", "opcion.pdf"],
    ]);
    expect(own.docs[0]!.artifactId).toBe(latest.artifactId);
    expect(own.notice).toBeNull();
    expect(view!.people[1]!.state).toBe("vigente");
  });

  it("shows Vencida with filesDeleted for the person whose latest PDF was deleted", async () => {
    const certificate = await addCertificate({ targetCuit: REP, validUntil: dayFromToday(-100) });
    await db.prisma.artifact.delete({ where: { id: certificate.artifactId! } });

    const view = await constancias.getClientConstancias(userA, clientId);

    const person = view!.people.find((p) => p.cuit === REP)!;
    expect(person).toMatchObject({ state: "vencida", filesDeleted: true, needsRequest: true });
    expect(person.docs).toEqual([
      expect.objectContaining({ artifactId: null, verifier: "840216395027" }),
    ]);
    // The certificate row itself survives the PDF.
    expect(
      await db.prisma.registrationCertificate.count({
        where: { id: certificate.id, artifactId: null },
      }),
    ).toBe(1);
  });

  it("returns nothing for another user's client or a missing one", async () => {
    expect(await constancias.getClientConstancias(userB, clientId)).toBeNull();
    expect(await constancias.getClientConstancias(userA, randomUUID())).toBeNull();
  });
});
