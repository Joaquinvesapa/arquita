import "server-only";
import {
  JOB_INTERRUPTED_MESSAGE,
  OPERATION_JOB_QUEUE_OPTIONS,
  VERIFY_CREDENTIAL_OPERATION,
} from "@gestion-arca/arca";
import { prisma, type Prisma } from "@gestion-arca/db";

import type { ActiveCheck } from "./credential-check.ts";
import { ENQUEUE_FAILED_CODE, STALE_CODE } from "./gestion-states.ts";

/** Puts a job on the worker queue; injected so tests never touch pg-boss. */
export type EnqueueOperationJob = (job: { jobId: string; clientId: string }) => Promise<void>;

export type CredentialCheckResult =
  | { ok: true; started: boolean }
  | { ok: false; error: string; notFound?: true };

const NOT_FOUND = "No encontramos ese cliente.";
const NO_CREDENTIAL = "Este cliente no tiene clave fiscal cargada.";
const ENQUEUE_FAILED = "No pudimos iniciar la prueba. Probá de nuevo en unos minutos.";
const STALE_CHECK = "La prueba anterior se interrumpió.";

/**
 * An active row untouched for longer than pg-boss's expiration was abandoned
 * (the worker died and pg-boss gave up without running the handler): it no
 * longer blocks the button.
 */
const STALE_AFTER_MS = OPERATION_JOB_QUEUE_OPTIONS.expireInSeconds * 1000;

type Db = Prisma.TransactionClient;

interface NewCheck {
  runId: string;
  jobId: string;
}

function activeWhere(userId: string, clientId: string): Prisma.OperationJobWhereInput {
  return {
    clientId,
    status: { in: ["QUEUED", "RUNNING"] },
    run: { userId, operationType: VERIFY_CREDENTIAL_OPERATION },
  };
}

async function findActive(db: Db, userId: string, clientId: string): Promise<ActiveCheck | null> {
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

/** The client's queued or running "Probar clave" check, scoped to the accountant. */
export function getActiveCredentialCheck(
  userId: string,
  clientId: string,
): Promise<ActiveCheck | null> {
  return findActive(prisma, userId, clientId);
}

/**
 * Starts a "Probar clave" check for one of the accountant's clients: an internal
 * verify-credential run with one job, handed to the worker. While a check is
 * queued or running, it starts nothing (`started: false`). A per-client
 * advisory lock makes concurrent requests (two tabs, double clicks) start one.
 */
export async function requestCredentialCheck(
  userId: string,
  clientId: string,
  enqueue: EnqueueOperationJob,
): Promise<CredentialCheckResult> {
  const created = await prisma.$transaction(
    async (tx): Promise<CredentialCheckResult | NewCheck> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"credential-check:" + clientId}))`;
      const client = await tx.client.findFirst({
        where: { id: clientId, userId },
        select: { id: true, cuit: true, credential: { select: { id: true } } },
      });
      if (!client) return { ok: false, error: NOT_FOUND, notFound: true };
      if (!client.credential) return { ok: false, error: NO_CREDENTIAL };
      if (await findActive(tx, userId, clientId)) return { ok: true, started: false };

      const now = new Date();
      // Close abandoned rows so they do not linger as "running" forever.
      await tx.operationJob.updateMany({
        where: activeWhere(userId, clientId),
        data: { status: "FAILED", error: STALE_CHECK, errorCode: STALE_CODE, finishedAt: now },
      });
      const run = await tx.operationRun.create({
        data: {
          userId,
          operationType: VERIFY_CREDENTIAL_OPERATION,
          params: {},
          jobs: { create: { clientId, targetCuit: client.cuit } },
        },
        select: { id: true, jobs: { select: { id: true } } },
      });
      const jobId = run.jobs[0]?.id;
      if (!jobId) throw new Error("verify-credential run created without its job");
      return { runId: run.id, jobId };
    },
  );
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
