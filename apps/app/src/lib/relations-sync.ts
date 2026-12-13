import "server-only";
import {
  JOB_INTERRUPTED_MESSAGE,
  OPERATION_JOB_QUEUE_OPTIONS,
  SYNC_RELATIONS_OPERATION,
} from "@gestion-arca/arca";
import { prisma, type Prisma } from "@gestion-arca/db";

import type { EnqueueOperationJob } from "./credential-checks.ts";
import { credentialStatus } from "./credential-status.ts";
import { ENQUEUE_FAILED_CODE, STALE_CODE } from "./gestion-states.ts";
import type { ActiveSync, RelationsPerson } from "./relations-state.ts";

export type RelationsSyncResult =
  | { ok: true; started: boolean }
  | { ok: false; error: string; notFound?: true };

const NOT_FOUND = "No encontramos ese cliente.";
const NO_CREDENTIAL = "Este cliente no tiene clave fiscal cargada.";
const NO_RELATIONS = "Este cliente no tiene relaciones marcadas.";
const KEY_REJECTED =
  "ARCA rechazó la clave fiscal guardada. Cargá la clave nueva para leer las relaciones.";
const ENQUEUE_FAILED = "No pudimos iniciar la lectura. Probá de nuevo en unos minutos.";
const STALE_SYNC = "La lectura anterior se interrumpió.";

/**
 * An active row untouched for longer than pg-boss's expiration was abandoned
 * (the worker died and pg-boss gave up without running the handler): it no
 * longer blocks the button.
 */
const STALE_AFTER_MS = OPERATION_JOB_QUEUE_OPTIONS.expireInSeconds * 1000;

type Db = Prisma.TransactionClient;

interface NewSync {
  runId: string;
  jobId: string;
}

function activeWhere(userId: string, clientId: string): Prisma.OperationJobWhereInput {
  return {
    clientId,
    status: { in: ["QUEUED", "RUNNING"] },
    run: { userId, operationType: SYNC_RELATIONS_OPERATION },
  };
}

async function findActive(db: Db, userId: string, clientId: string): Promise<ActiveSync | null> {
  const job = await db.operationJob.findFirst({
    where: {
      ...activeWhere(userId, clientId),
      updatedAt: { gt: new Date(Date.now() - STALE_AFTER_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: { status: true, step: true, attempts: true, error: true },
  });
  if (!job || (job.status !== "QUEUED" && job.status !== "RUNNING")) return null;
  return {
    status: job.status,
    step: job.step,
    attempts: job.attempts,
    interrupted: job.error === JOB_INTERRUPTED_MESSAGE,
  };
}

/** The client's queued or running relations read, scoped to the accountant. */
export function getActiveRelationsSync(
  userId: string,
  clientId: string,
): Promise<ActiveSync | null> {
  return findActive(prisma, userId, clientId);
}

/**
 * What the client page shows under "Personas que representa": the stored representees and the
 * running read, or null when the client is not the accountant's. Never touches the clave.
 */
export async function getClientRelations(
  userId: string,
  clientId: string,
): Promise<{ representees: RelationsPerson[]; activeSync: ActiveSync | null } | null> {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    select: {
      representees: {
        select: { cuit: true, name: true, services: true },
        orderBy: [{ name: "asc" }, { cuit: "asc" }],
      },
    },
  });
  if (!client) return null;
  return {
    representees: client.representees,
    activeSync: await findActive(prisma, userId, clientId),
  };
}

/**
 * Starts a relations read for one of the accountant's clients: an internal sync-relations run
 * with one job on the client's own CUIT, handed to the worker (which logs in to ARCA and reads
 * the Administrador de Relaciones). The client must have the relations check on and a clave that
 * ARCA did not reject. While a read is queued or running, it starts nothing (`started: false`).
 * A per-client advisory lock makes concurrent requests (two tabs, double clicks) start one.
 */
export async function requestRelationsSync(
  userId: string,
  clientId: string,
  enqueue: EnqueueOperationJob,
): Promise<RelationsSyncResult> {
  const created = await prisma.$transaction(async (tx): Promise<RelationsSyncResult | NewSync> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"relations-sync:" + clientId}))`;
    const client = await tx.client.findFirst({
      where: { id: clientId, userId },
      select: {
        id: true,
        cuit: true,
        hasRelations: true,
        credential: { select: { id: true, lastLoginOk: true } },
      },
    });
    if (!client) return { ok: false, error: NOT_FOUND, notFound: true };
    if (!client.hasRelations) return { ok: false, error: NO_RELATIONS };
    if (!client.credential) return { ok: false, error: NO_CREDENTIAL };
    if (credentialStatus(client.credential.lastLoginOk) === "rejected") {
      return { ok: false, error: KEY_REJECTED };
    }
    if (await findActive(tx, userId, clientId)) return { ok: true, started: false };

    const now = new Date();
    // Close abandoned rows so they do not linger as "running" forever.
    await tx.operationJob.updateMany({
      where: activeWhere(userId, clientId),
      data: { status: "FAILED", error: STALE_SYNC, errorCode: STALE_CODE, finishedAt: now },
    });
    const run = await tx.operationRun.create({
      data: {
        userId,
        operationType: SYNC_RELATIONS_OPERATION,
        params: {},
        jobs: { create: { clientId, targetCuit: client.cuit } },
      },
      select: { id: true, jobs: { select: { id: true } } },
    });
    const jobId = run.jobs[0]?.id;
    if (!jobId) throw new Error("sync-relations run created without its job");
    return { runId: run.id, jobId };
  });
  if ("ok" in created) return created;

  // Enqueue after the commit, so the worker always finds the job row.
  try {
    await enqueue({ jobId: created.jobId, clientId });
  } catch {
    // Never log the error: it can carry connection details.
    const now = new Date();
    await prisma.$transaction([
      prisma.operationJob.update({
        where: { id: created.jobId },
        data: {
          status: "FAILED",
          error: ENQUEUE_FAILED,
          errorCode: ENQUEUE_FAILED_CODE,
          finishedAt: now,
        },
      }),
      prisma.operationRun.update({
        where: { id: created.runId },
        data: { status: "FAILED", finishedAt: now },
      }),
    ]);
    return { ok: false, error: ENQUEUE_FAILED };
  }
  return { ok: true, started: true };
}
