import { randomBytes, randomUUID } from "node:crypto";

import { prisma } from "@arquita/db";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";

import { createClientForUser } from "@/lib/clients";
import type { EnqueueOperationJob } from "@/lib/credential-checks";

/**
 * Integration tests against a real Postgres, like credential-checks.db.test.ts: throw-away
 * users removed in `afterAll` (clients, runs, jobs and artifacts cascade). Opt in with
 * CLIENTS_DB_TEST=1 and DATABASE_URL. The queue is a fake `enqueue`: nothing reaches pg-boss.
 */
export const dbEnabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

export const OWN = "20284561237";
export const REP_OK = "30715984326";
export const REP_NO = "30716200154";
export const OTHER = "20331112225";
export const SERVICE = "Mis Comprobantes";

export function isoDaysAgo(days: number): string {
  const ms = Date.now() - days * 86_400_000;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

export const period = { dateFrom: isoDaysAgo(8), dateTo: isoDaysAgo(2) };

/** Two accountants without clients nor runs before each test, and how to give them some. */
export function gestionesDb() {
  const key = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `ge-a-${run}`;
  const userB = `ge-b-${run}`;
  async function newClient(userId: string, cuit: string, name = "Cliente") {
    const result = await createClientForUser(
      userId,
      { name, cuit, ivaCondition: null, clave: "clave-secreta" },
      key,
    );
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    return result.id;
  }

  async function withRepresentees(clientId: string, hasRelations = true) {
    await prisma.client.update({
      where: { id: clientId },
      data: { hasRelations, relationsSyncedAt: new Date() },
    });
    await prisma.clientRepresentee.createMany({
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
      prisma.operationRun.count({ where: { userId: { in: [userA, userB] } } }),
      prisma.operationJob.count({ where: { run: { userId: { in: [userA, userB] } } } }),
    ]);
    return { runs, jobs };
  }

  const ok = () => vi.fn<EnqueueOperationJob>(() => Promise.resolve());

  beforeAll(async () => {
    await Promise.all(
      [userA, userB].map((id) =>
        prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
  });

  beforeEach(async () => {
    await prisma.operationRun.deleteMany({ where: { userId: { in: [userA, userB] } } });
    await prisma.client.deleteMany({ where: { userId: { in: [userA, userB] } } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await prisma.$disconnect();
  });

  /** A client representing REP_OK, with Sistema registral, and REP_NO, without it. */
  async function registralClient(userId = userA, cuit = OWN, name = "Cliente") {
    const id = await newClient(userId, cuit, name);
    await prisma.client.update({
      where: { id },
      data: { hasRelations: true, relationsSyncedAt: new Date() },
    });
    await prisma.clientRepresentee.createMany({
      data: [
        {
          clientId: id,
          cuit: REP_OK,
          name: "Fideicomiso Los Aromos",
          services: [" Sistema registral "],
        },
        { clientId: id, cuit: REP_NO, name: "Sucesión de Hugo", services: [SERVICE] },
      ],
    });
    return id;
  }

  return { userA, userB, newClient, withRepresentees, registralClient, input, counts, ok };
}
