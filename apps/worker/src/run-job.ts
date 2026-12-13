import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import {
  ArcaError,
  classifyJobError,
  getOperation,
  JOB_INTERRUPTED_MESSAGE,
  type LoginThrottle,
  OPERATION_JOB_MAX_ATTEMPTS,
  type OperationContext,
  startJobTracing,
  stopJobTracing,
} from "@gestion-arca/arca";
import { credentialsKeyFromEnv } from "@gestion-arca/crypto";
import { prisma, type OperationJobStep, type Prisma } from "@gestion-arca/db";
import type { Browser, BrowserContext } from "playwright";

import { ensureArcaSession, newClientContext, recordJobFailure } from "./arca-session.ts";
import { planCertificates } from "./certificates.ts";
import { jobErrorCode } from "./job-error.ts";
import { planRelationsFailure, planRelationsSync, SYNC_RELATIONS_OPERATION } from "./relations.ts";
import { computeRunStatus, isRunFinished } from "./run-status.ts";
import { createArtifactSaver, withRetention, type StoredArtifact } from "./storage.ts";

export interface RunJobDeps {
  /** Returns a connected browser, relaunching it if it crashed. */
  getBrowser: () => Promise<Browser>;
  /** Spaces logins across every job of this worker. */
  loginThrottle: LoginThrottle;
  storageDir: string;
  signal: AbortSignal;
  log: (message: string) => void;
}

/** Message stored on the job; never includes credentials. */
function userMessage(error: unknown): string {
  if (error instanceof ArcaError) return error.message;
  return "Error interno al procesar el trabajo";
}

async function refreshRunStatus(runId: string): Promise<void> {
  const jobs = await prisma.operationJob.findMany({
    where: { runId },
    select: { status: true },
  });
  const status = computeRunStatus(jobs.map((j) => j.status));
  const now = new Date();
  await prisma.operationRun.update({
    where: { id: runId },
    data: {
      status,
      finishedAt: isRunFinished(status) ? now : null,
    },
  });
}

export interface JobSuccess {
  job: { id: string; clientId: string; targetCuit: string };
  operationType: string;
  result: unknown;
  saved: StoredArtifact[];
}

/**
 * Stores a succeeded job in one transaction, so a read is never half-stored: the artifacts,
 * what the operation's result adds (relations, registration certificates) and the job's success
 * all commit together. A malformed result throws and rolls everything back.
 */
export async function commitJobSuccess(input: JobSuccess): Promise<void> {
  const { job, operationType, result, saved } = input;
  const relations =
    operationType === SYNC_RELATIONS_OPERATION
      ? planRelationsSync(job.clientId, result, new Date())
      : undefined;
  await prisma.$transaction(async (tx) => {
    if (relations) {
      for (const args of relations.upserts) await tx.clientRepresentee.upsert(args);
      await tx.clientRepresentee.deleteMany({ where: relations.deleteWhere });
      await tx.client.update({ where: { id: job.clientId }, data: relations.clientUpdate });
    }
    // One by one: the certificates link to the generated artifact ids.
    const artifacts: Array<{ id: string; path: string }> = [];
    for (const a of saved) {
      const row = await tx.artifact.create({
        data: { ...a, jobId: job.id },
        select: { id: true, path: true },
      });
      artifacts.push(row);
    }
    const certificates = planCertificates({ operationType, result, job, artifacts });
    if (certificates.length > 0)
      await tx.registrationCertificate.createMany({ data: certificates });
    await tx.operationJob.update({
      where: { id: job.id },
      data: {
        status: "SUCCEEDED",
        result: (result ?? null) as Prisma.InputJsonValue,
        error: null,
        errorCode: null,
        finishedAt: new Date(),
      },
    });
  });
}

/** Processes one OperationJob. Throws only for retryable failures. */
export async function runJob(jobId: string, deps: RunJobDeps): Promise<void> {
  const job = await prisma.operationJob.findUnique({
    where: { id: jobId },
    include: { run: true, client: { include: { credential: true } } },
  });
  if (!job) {
    deps.log(`job ${jobId} not found, skipping`);
    return;
  }
  // Final states are never re-run, even if pg-boss redelivers the message.
  if (job.status === "SUCCEEDED" || job.status === "FAILED" || job.status === "CANCELLED") return;

  const { run, client } = job;
  const { attempts } = await prisma.operationJob.update({
    where: { id: job.id },
    data: {
      status: "RUNNING",
      step: "WAITING",
      attempts: { increment: 1 },
      startedAt: new Date(),
      error: null,
      errorCode: null,
    },
    select: { attempts: true },
  });
  await prisma.operationRun.update({
    where: { id: run.id },
    data: { status: "RUNNING", startedAt: run.startedAt ?? new Date(), finishedAt: null },
  });

  let retryableError: Error | undefined;
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let tracing = false;
  // Failures before the session is ready speak about the clave; later ones do not.
  let loggedIn = false;
  const setStep = async (step: OperationJobStep): Promise<void> => {
    await prisma.operationJob.update({ where: { id: job.id }, data: { step } });
  };
  try {
    const operation = getOperation(run.operationType);
    const parsed = operation.paramsSchema.safeParse(run.params);
    if (!parsed.success)
      throw new ArcaError("INVALID_PARAMS", "Los parámetros de la operación no son válidos");
    if (!client.credential) {
      throw new ArcaError("INVALID_CREDENTIALS", "El cliente no tiene clave fiscal cargada");
    }

    const key = credentialsKeyFromEnv();
    browser = await deps.getBrowser();
    const opened = await newClientContext(browser, client.credential, client.id, key);
    context = opened.context;
    const page = await context.newPage();
    const session = await ensureArcaSession(
      page,
      client.credential,
      client.id,
      key,
      opened.restored,
      {
        signal: deps.signal,
        loginThrottle: deps.loginThrottle,
        onStep: setStep,
      },
    );
    loggedIn = true;
    await setStep("OPERATION");
    deps.log(`job ${job.id} arca session: ${session}`);
    // Only after the login: traces record typed values, including the clave.
    await startJobTracing(context);
    tracing = true;

    const saved: StoredArtifact[] = [];
    const saveInner = withRetention(
      operation,
      createArtifactSaver(deps.storageDir, run.id, job.id),
    );
    const operationContext: OperationContext = {
      page,
      client: {
        id: client.id,
        cuit: client.cuit,
        loginCuit: client.credential.loginCuit,
        name: client.name,
      },
      target: { cuit: job.targetCuit },
      saveArtifact: async (input) => {
        const stored = await saveInner(input);
        saved.push(stored);
        // The operation (and the job's result) never sees the deletion date.
        const { deleteAfter: _deleteAfter, ...artifact } = stored;
        return artifact;
      },
      log: (message) => deps.log(`[job ${job.id}] ${message}`),
      signal: deps.signal,
    };
    const result = await operation.run(operationContext, parsed.data);

    await commitJobSuccess({
      job: { id: job.id, clientId: client.id, targetCuit: job.targetCuit },
      operationType: run.operationType,
      result,
      saved,
    });
    if (tracing) {
      tracing = false;
      await stopJobTracing(context);
    }
  } catch (error) {
    if (tracing && context) {
      tracing = false;
      const tracesDir = resolve(deps.storageDir, "traces");
      const tracePath = resolve(tracesDir, `${job.id}-attempt-${attempts}.zip`);
      await mkdir(tracesDir, { recursive: true })
        .then(() => stopJobTracing(context!, tracePath))
        .then(() => deps.log(`job ${job.id} trace saved: traces/${job.id}-attempt-${attempts}.zip`))
        .catch(() => undefined);
    }
    // No browser yet means getBrowser() itself failed to (re)launch Chromium.
    const arcaError = classifyJobError(error, {
      browserConnected: browser?.isConnected() ?? false,
    });
    // A retryable failure with attempts left goes back to QUEUED, so the run
    // keeps reading RUNNING until pg-boss retries it; only the last attempt fails.
    // A shutdown interruption is not the job's fault: requeue it so pg-boss
    // runs it again after the worker restarts.
    const interrupted = deps.signal.aborted;
    const willRetry =
      (interrupted || arcaError?.retryable === true) && attempts < OPERATION_JOB_MAX_ATTEMPTS;
    deps.log(
      `job ${job.id} ${interrupted ? "interrupted" : `failed: ${arcaError?.code ?? "INTERNAL"}`}${willRetry ? " (will retry)" : ""}`,
    );
    // A requeued job is not failed: it keeps its message but no code.
    const errorCode = jobErrorCode(arcaError, interrupted);
    await prisma.operationJob.update({
      where: { id: job.id },
      data: willRetry
        ? {
            status: "QUEUED",
            step: null,
            error: interrupted ? JOB_INTERRUPTED_MESSAGE : userMessage(arcaError ?? error),
            errorCode: null,
          }
        : {
            status: "FAILED",
            error: interrupted ? JOB_INTERRUPTED_MESSAGE : userMessage(arcaError ?? error),
            errorCode,
            finishedAt: new Date(),
          },
    });
    if (!willRetry && run.operationType === SYNC_RELATIONS_OPERATION) {
      await prisma.client.update({
        where: { id: client.id },
        data: planRelationsFailure(arcaError?.code),
      });
    }
    if (arcaError && client.credential && !interrupted) {
      await recordJobFailure(client.credential.id, arcaError, {
        phase: loggedIn ? "operation" : "login",
        finalAttempt: !willRetry,
      });
    }
    // pg-boss stores what the handler throws: only the code, never the error.
    if (willRetry) retryableError = new Error(errorCode);
  } finally {
    await context?.close().catch(() => undefined);
    await refreshRunStatus(run.id);
  }
  if (retryableError) throw retryableError;
}
