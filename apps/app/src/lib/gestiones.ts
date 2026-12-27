import "server-only";
import {
  buenosAiresToday,
  CCMA_KINDS,
  CCMA_OPERATION,
  CCMA_OUTPUTS,
  ccmaMonthCount,
  CONSTANCIA_INSCRIPCION_OPERATION,
  DATOS_REGISTRALES_OPERATION,
  DATOS_REGISTRALES_PDF_KIND,
  getOperation,
  MIS_COMPROBANTES_KINDS,
  MIS_COMPROBANTES_OPERATION,
} from "@arquita/arca";
import { prisma, Prisma } from "@arquita/db";
import { z } from "zod";

import { holdsCcma } from "../gestiones/ccma/meta.ts";
import { ccmaJobState, type CcmaOutputChoice } from "../gestiones/ccma/run.ts";
import {
  constanciaMismatch,
  constanciaStatus,
} from "../gestiones/constancia-inscripcion/vigencia.ts";
import type { EnqueueOperationJob } from "./credential-checks.ts";
import { credentialStatus } from "./credential-status.ts";
import { formatCuit } from "./cuit.ts";
import {
  BLOCK_MESSAGES,
  blockReason,
  buildPersons,
  type Kind,
  type FormClient,
} from "./gestion-form.ts";
import { isPublicOperation, publicOperationIds } from "./gestion-operations.ts";
import {
  ENQUEUE_FAILED_CODE,
  ENQUEUE_FAILED_MESSAGE,
  failureAdvice,
  isRetryableFailure,
  jobPhase,
  overallState,
  runProgress,
  type LauncherClient,
  type OverallState,
  type Phase,
  type RunProgress,
} from "./gestion-states.ts";

/**
 * Server-side data access for gestiones (bulk operations). Every function takes the session
 * user id and scopes every query by it: another accountant's client, run, job or artifact
 * behaves exactly like a missing one. Queries use explicit `select`s: no clave, no session,
 * no storage path ever leaves this module.
 */

const BAD_INPUT = "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.";
const UNKNOWN_OPERATION = "Esa operación no está disponible.";
const NO_CLIENTS = "Elegí al menos un cliente.";
const CLIENT_NOT_FOUND = "No encontramos alguno de los clientes elegidos.";
const BAD_PERSON = "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.";
const BAD_PERSON_CONSTANCIA =
  "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.";
const BAD_PERSON_DATOS_REGISTRALES =
  "Alguna de las personas elegidas no se puede usar para Datos registrales.";
const BAD_PERSON_CCMA = "Alguna de las personas elegidas no se puede usar para el CCMA.";

/** The Sistema registral operations: same persons, no params; only the error copy differs. */
const REGISTRAL_LAUNCHES: Record<string, string> = {
  [CONSTANCIA_INSCRIPCION_OPERATION]: BAD_PERSON_CONSTANCIA,
  [DATOS_REGISTRALES_OPERATION]: BAD_PERSON_DATOS_REGISTRALES,
};
/** ARCA's name for the service the constancia needs (compared ignoring case and spacing). */
export const REGISTRAL_SERVICE = "Sistema registral";
const RUN_NOT_FOUND = "No encontramos esa gestión.";
const NOTHING_TO_RETRY = "No hay trabajos para reintentar.";
const MAX_JOBS = 300;

export type LaunchResult =
  | { ok: true; runId: string; jobs: number; notQueued: number }
  | { ok: false; error: string };

const launchSchema = z.object({
  operation: z.string(),
  kinds: z.array(z.string()),
  dateFrom: z.string(),
  dateTo: z.string(),
  targets: z
    .array(z.object({ clientId: z.string().min(1), cuits: z.array(z.string()) }))
    .max(MAX_JOBS),
});

const registralLaunchSchema = z
  .object({
    operation: z.enum([CONSTANCIA_INSCRIPCION_OPERATION, DATOS_REGISTRALES_OPERATION]),
    targets: z
      .array(z.object({ clientId: z.string().min(1), cuits: z.array(z.string()) }))
      .max(MAX_JOBS),
  })
  .passthrough();

const ccmaLaunchSchema = z
  .object({
    operation: z.literal(CCMA_OPERATION),
    targets: z
      .array(z.object({ clientId: z.string().min(1), cuits: z.array(z.string()) }))
      .max(MAX_JOBS),
  })
  .passthrough();

/**
 * Issues of the CCMA schema whose message is our Spanish copy (period rules, outputs): shown
 * as is. Any other issue (unknown key, wrong type, unknown output) is a generic bad input.
 */
const CCMA_COPY_ISSUES: ReadonlySet<string> = new Set(["custom", "too_small", "invalid_format"]);

type LaunchTarget = { clientId: string; cuits: string[] };

type Db = Prisma.TransactionClient;

/** Run status from its jobs, like the worker computes it when a job ends. */
function runStatusFor(
  statuses: readonly string[],
): "PENDING" | "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED" | "CANCELLED" {
  if (statuses.length === 0) return "PENDING";
  if (statuses.some((s) => s === "QUEUED" || s === "RUNNING")) return "RUNNING";
  if (statuses.every((s) => s === "CANCELLED")) return "CANCELLED";
  const succeeded = statuses.filter((s) => s === "SUCCEEDED").length;
  if (succeeded === statuses.length) return "COMPLETED";
  return succeeded === 0 ? "FAILED" : "PARTIAL";
}

async function refreshRunStatus(db: Db, runId: string): Promise<void> {
  const jobs = await db.operationJob.findMany({ where: { runId }, select: { status: true } });
  const status = runStatusFor(jobs.map((job) => job.status));
  await db.operationRun.update({
    where: { id: runId },
    data: { status, finishedAt: status === "RUNNING" || status === "PENDING" ? null : new Date() },
  });
}

const clientSelect = {
  id: true,
  name: true,
  cuit: true,
  active: true,
  hasRelations: true,
  ivaCondition: true,
  relationsSyncedAt: true,
  credential: { select: { id: true, lastLoginOk: true } },
  representees: { select: { cuit: true, name: true, services: true } },
} satisfies Prisma.ClientSelect;

type ClientRow = Prisma.ClientGetPayload<{ select: typeof clientSelect }>;

function toFormClient(row: ClientRow): FormClient {
  return {
    id: row.id,
    name: row.name,
    cuit: row.cuit,
    active: row.active,
    hasCredential: row.credential !== null,
    credentialStatus: credentialStatus(row.credential?.lastLoginOk),
    hasRelations: row.hasRelations,
    relationsSyncedAt: row.relationsSyncedAt?.toISOString() ?? null,
    persons: buildPersons(row, row.representees),
  };
}

function normalizeService(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** True when `services` (as ARCA wrote them) include `wanted`, ignoring case and spacing. */
export function holdsService(services: readonly string[], wanted: string): boolean {
  return services.some((service) => normalizeService(service) === normalizeService(wanted));
}

/**
 * The persons the constancia can run on: the client's own (always, like Mis Comprobantes) and,
 * with the relations check on, the represented ones holding "Sistema registral".
 */
function constanciaCuits(row: ClientRow): Set<string> {
  const cuits = new Set([row.cuit]);
  if (row.hasRelations) {
    for (const r of row.representees) {
      if (holdsService(r.services, REGISTRAL_SERVICE)) cuits.add(r.cuit);
    }
  }
  return cuits;
}

/** The persons CCMA can run on: the client's own and the represented ones holding CCMA. */
function ccmaCuits(row: ClientRow): Set<string> {
  const cuits = new Set([row.cuit]);
  if (row.hasRelations) {
    for (const r of row.representees) {
      if (holdsCcma(r.services)) cuits.add(r.cuit);
    }
  }
  return cuits;
}

/**
 * Per person, the vigencia of the latest run's constancia and the latest constancia of any kind
 * (for the pill). The vigencia is the Inscripción's; when the latest run printed none (ARCA
 * showed that monotributista only the Opción), the Opción's.
 */
async function loadCertificateFacts(clientIds: string[]) {
  const key = (clientId: string, cuit: string) => `${clientId}:${cuit}`;
  const latest = (kind?: "INSCRIPCION") =>
    prisma.registrationCertificate.findMany({
      where: { clientId: { in: clientIds }, ...(kind ? { kind } : {}) },
      distinct: ["clientId", "targetCuit"],
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        clientId: true,
        targetCuit: true,
        jobId: true,
        validUntil: true,
        monotributista: true,
      },
    });
  const [inscripcion, any] = await Promise.all([latest("INSCRIPCION"), latest()]);
  const latestInscripcion = new Map(inscripcion.map((c) => [key(c.clientId, c.targetCuit), c]));
  return {
    validUntil: new Map(
      any.map((c) => {
        const k = key(c.clientId, c.targetCuit);
        const fromRun = latestInscripcion.get(k)?.jobId === c.jobId ? latestInscripcion.get(k)! : c;
        return [k, fromRun.validUntil?.toISOString().slice(0, 10) ?? null];
      }),
    ),
    monotributista: new Map(any.map((c) => [key(c.clientId, c.targetCuit), c.monotributista])),
    key,
  };
}

/**
 * The accountant's clients with the persons each one can act on, for "Nueva gestión", with
 * what the constancia needs: who holds "Sistema registral", the "Monotributista" pill and the
 * latest constancia's vigencia (relative to `today`, a Buenos Aires ISO date).
 */
export async function listGestionClients(
  userId: string,
  today: string = buenosAiresToday(),
): Promise<LauncherClient[]> {
  const rows = await prisma.client.findMany({
    where: { userId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: clientSelect,
  });
  const facts = await loadCertificateFacts(rows.map((row) => row.id));
  return rows.map((row): LauncherClient => {
    const form = toFormClient(row);
    const registral = constanciaCuits(row);
    const ccma = ccmaCuits(row);
    return {
      ...form,
      persons: form.persons.map((person) => {
        const k = facts.key(row.id, person.cuit);
        const fromConstancia = facts.monotributista.get(k) === true;
        const marked = person.own && row.ivaCondition === "MONOTRIBUTISTA";
        return {
          ...person,
          registral: registral.has(person.cuit),
          ccma: ccma.has(person.cuit),
          monotributista: marked || fromConstancia,
          monotributistaWhy: marked ? "marked" : fromConstancia ? "constancia" : null,
          constancia: constanciaStatus(facts.validUntil.get(k) ?? null, today),
        };
      }),
    };
  });
}

/**
 * Launches a gestión: one run with one job per (client, person). Everything is validated
 * before anything is written: the session user owns every client, every person is the
 * client's own CUIT or one of its represented persons holding the service, every client can
 * run, and the params pass the operation's schema. Any invalid item rejects the whole request.
 */
export async function launchGestion(
  userId: string,
  raw: unknown,
  enqueue: EnqueueOperationJob,
): Promise<LaunchResult> {
  const head = z.object({ operation: z.string() }).passthrough().safeParse(raw);
  if (head.success && Object.hasOwn(REGISTRAL_LAUNCHES, head.data.operation)) {
    return launchRegistral(userId, raw, enqueue);
  }
  if (head.success && head.data.operation === CCMA_OPERATION) {
    return launchCcma(userId, raw, enqueue);
  }

  const parsed = launchSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: BAD_INPUT };
  const input = parsed.data;

  if (input.operation !== MIS_COMPROBANTES_OPERATION || !isPublicOperation(input.operation)) {
    return { ok: false, error: UNKNOWN_OPERATION };
  }
  const params = getOperation(input.operation).paramsSchema.safeParse({
    kinds: input.kinds,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
  });
  if (!params.success) return { ok: false, error: params.error.issues[0]?.message ?? BAD_INPUT };

  return createRun(
    userId,
    input.operation,
    params.data as Prisma.InputJsonValue,
    input.targets,
    (row) =>
      new Set(
        toFormClient(row)
          .persons.filter((person) => person.hasService)
          .map((person) => person.cuit),
      ),
    BAD_PERSON,
    enqueue,
  );
}

/**
 * The Sistema registral operations (constancia, Datos registrales) take no params: anything
 * beyond the operation and the targets is rejected.
 */
async function launchRegistral(
  userId: string,
  raw: unknown,
  enqueue: EnqueueOperationJob,
): Promise<LaunchResult> {
  const parsed = registralLaunchSchema.safeParse(raw);
  if (!parsed.success || !isPublicOperation(parsed.data.operation)) {
    return { ok: false, error: BAD_INPUT };
  }
  const { operation, targets, ...rest } = parsed.data;
  const params = getOperation(operation).paramsSchema.safeParse(rest);
  if (!params.success) return { ok: false, error: BAD_INPUT };
  return createRun(
    userId,
    operation,
    params.data as Prisma.InputJsonValue,
    targets,
    constanciaCuits,
    REGISTRAL_LAUNCHES[operation] ?? BAD_INPUT,
    enqueue,
  );
}

/**
 * CCMA: the period and outputs go through the operation's own schema (strict: anything else
 * is rejected); its Spanish messages (48 months, no outputs, ...) reach the accountant as is.
 */
async function launchCcma(
  userId: string,
  raw: unknown,
  enqueue: EnqueueOperationJob,
): Promise<LaunchResult> {
  const parsed = ccmaLaunchSchema.safeParse(raw);
  if (!parsed.success || !isPublicOperation(parsed.data.operation)) {
    return { ok: false, error: BAD_INPUT };
  }
  const { operation, targets, ...rest } = parsed.data;
  const params = getOperation(operation).paramsSchema.safeParse(rest);
  if (!params.success) {
    const issues = params.error.issues;
    const copy = issues.every((issue) => CCMA_COPY_ISSUES.has(issue.code));
    return { ok: false, error: (copy ? issues[0]?.message : undefined) ?? BAD_INPUT };
  }
  return createRun(
    userId,
    operation,
    params.data as Prisma.InputJsonValue,
    targets,
    ccmaCuits,
    BAD_PERSON_CCMA,
    enqueue,
  );
}

/**
 * Shared by every operation: validates the targets (ownership, persons, clients that can
 * run) and only then writes the run and its jobs and enqueues them. `allowedCuits` says
 * which persons of a client the operation can act on.
 */
async function createRun(
  userId: string,
  operation: string,
  params: Prisma.InputJsonValue,
  targetList: readonly LaunchTarget[],
  allowedCuits: (row: ClientRow) => Set<string>,
  badPerson: string,
  enqueue: EnqueueOperationJob,
): Promise<LaunchResult> {
  const input = { targets: targetList };
  if (input.targets.length === 0) return { ok: false, error: NO_CLIENTS };
  const clientIds = input.targets.map((t) => t.clientId);
  if (new Set(clientIds).size !== clientIds.length) return { ok: false, error: BAD_INPUT };
  let jobCount = 0;
  for (const target of input.targets) {
    if (target.cuits.length === 0 || new Set(target.cuits).size !== target.cuits.length) {
      return { ok: false, error: BAD_INPUT };
    }
    jobCount += target.cuits.length;
  }
  if (jobCount > MAX_JOBS) return { ok: false, error: BAD_INPUT };

  const rows = await prisma.client.findMany({
    where: { id: { in: clientIds }, userId },
    select: clientSelect,
  });
  if (rows.length !== clientIds.length) return { ok: false, error: CLIENT_NOT_FOUND };
  const byId = new Map(rows.map((row) => [row.id, row]));

  for (const target of input.targets) {
    const row = byId.get(target.clientId);
    if (!row) return { ok: false, error: CLIENT_NOT_FOUND };
    const client = toFormClient(row);
    const reason = blockReason(client);
    if (reason) return { ok: false, error: `${client.name}: ${BLOCK_MESSAGES[reason]}` };
    const allowed = allowedCuits(row);
    if (!target.cuits.every((cuit) => allowed.has(cuit))) return { ok: false, error: badPerson };
  }

  const created = await prisma.operationRun.create({
    data: {
      userId,
      operationType: operation,
      params,
      jobs: {
        create: input.targets.flatMap((target) =>
          target.cuits.map((cuit) => ({ clientId: target.clientId, targetCuit: cuit })),
        ),
      },
    },
    select: { id: true, jobs: { select: { id: true, clientId: true, targetCuit: true } } },
  });

  // Enqueue after the commit, so the worker always finds the job row; in the order chosen.
  const order = input.targets.flatMap((t) => t.cuits.map((cuit) => `${t.clientId}:${cuit}`));
  const jobs = [...created.jobs].sort(
    (a, b) =>
      order.indexOf(`${a.clientId}:${a.targetCuit}`) -
      order.indexOf(`${b.clientId}:${b.targetCuit}`),
  );
  const failedIds = await enqueueAll(jobs, enqueue);
  if (failedIds.length > 0) await markNotQueued(created.id, failedIds);
  if (failedIds.length === jobs.length) return { ok: false, error: ENQUEUE_FAILED_MESSAGE };
  return { ok: true, runId: created.id, jobs: jobs.length, notQueued: failedIds.length };
}

/** Sends every job; returns the ids of the ones the queue did not accept. */
async function enqueueAll(
  jobs: readonly { id: string; clientId: string }[],
  enqueue: EnqueueOperationJob,
): Promise<string[]> {
  const failed: string[] = [];
  for (const job of jobs) {
    try {
      await enqueue({ jobId: job.id, clientId: job.clientId });
    } catch {
      // Never log the error: it can carry connection details.
      failed.push(job.id);
    }
  }
  return failed;
}

async function markNotQueued(runId: string, jobIds: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.operationJob.updateMany({
      where: { id: { in: jobIds }, runId, status: "QUEUED" },
      data: {
        status: "FAILED",
        step: null,
        error: ENQUEUE_FAILED_MESSAGE,
        errorCode: ENQUEUE_FAILED_CODE,
        finishedAt: new Date(),
      },
    });
    await refreshRunStatus(tx, runId);
  });
}

export type RetryResult = { ok: true; retried: number } | { ok: false; error: string };

/**
 * Re-enqueues the failed jobs of a run whose failure a new attempt can fix (an ARCA outage
 * or a browser crash); never the ones that need a corrected clave or relations. `jobIds`
 * narrows it to some jobs of the run. Each job moves FAILED → QUEUED in one conditional
 * update, so two concurrent requests enqueue it once.
 */
export async function retryFailedJobs(
  userId: string,
  runId: string,
  enqueue: EnqueueOperationJob,
  jobIds?: readonly string[],
): Promise<RetryResult> {
  const run = await prisma.operationRun.findFirst({
    where: { id: runId, userId, operationType: { in: publicOperationIds() } },
    select: {
      id: true,
      jobs: {
        where: { status: "FAILED", ...(jobIds ? { id: { in: [...jobIds] } } : {}) },
        select: {
          id: true,
          clientId: true,
          error: true,
          errorCode: true,
          client: {
            select: { active: true, credential: { select: { id: true, lastLoginOk: true } } },
          },
        },
      },
    },
  });
  if (!run) return { ok: false, error: RUN_NOT_FOUND };

  const candidates = run.jobs.filter(
    (job) =>
      isRetryableFailure(job.error, job.errorCode) &&
      blockReason({
        active: job.client.active,
        hasCredential: job.client.credential !== null,
        credentialStatus: credentialStatus(job.client.credential?.lastLoginOk),
      }) === null,
  );
  const requeued = await prisma.$transaction(async (tx) => {
    const moved: typeof candidates = [];
    for (const job of candidates) {
      const { count } = await tx.operationJob.updateMany({
        where: { id: job.id, runId, status: "FAILED" },
        data: {
          status: "QUEUED",
          step: null,
          attempts: 0,
          error: null,
          errorCode: null,
          result: Prisma.DbNull,
          startedAt: null,
          finishedAt: null,
        },
      });
      if (count === 1) moved.push(job);
    }
    if (moved.length > 0) {
      await tx.operationRun.update({
        where: { id: runId },
        data: { status: "RUNNING", finishedAt: null },
      });
    }
    return moved;
  });
  if (requeued.length === 0) return { ok: false, error: NOTHING_TO_RETRY };

  const failedIds = await enqueueAll(requeued, enqueue);
  if (failedIds.length > 0) await markNotQueued(runId, failedIds);
  const retried = requeued.length - failedIds.length;
  if (retried === 0) return { ok: false, error: ENQUEUE_FAILED_MESSAGE };
  return { ok: true, retried };
}

// ---------------------------------------------------------------------------------------
// Reading: list and detail
// ---------------------------------------------------------------------------------------

const storedParamsSchema = z.object({
  kinds: z.array(z.enum(MIS_COMPROBANTES_KINDS)).default([]),
  dateFrom: z.string().default(""),
  dateTo: z.string().default(""),
});

function readParams(value: unknown): { kinds: Kind[]; dateFrom: string; dateTo: string } {
  const parsed = storedParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : { kinds: [], dateFrom: "", dateTo: "" };
}

const storedCcmaParamsSchema = z.object({
  periodFrom: z.string(),
  periodTo: z.string(),
  outputs: z.array(z.enum(CCMA_OUTPUTS)),
});

/** A CCMA run's period and outputs; null for any other run (or unreadable params). */
function readCcmaParams(
  operation: string,
  value: unknown,
): { periodFrom: string; periodTo: string; outputs: CcmaOutputChoice[] } | null {
  if (operation !== CCMA_OPERATION) return null;
  const parsed = storedCcmaParamsSchema.safeParse(value);
  if (!parsed.success) return null;
  const { periodFrom, periodTo, outputs } = parsed.data;
  return { periodFrom, periodTo, outputs: [...outputs] };
}

const ccmaResultSchema = z.object({ calculationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

const resultSchema = z.object({
  kinds: z
    .record(
      z.string(),
      z.object({
        count: z.number().int().min(0).nullable(),
        warning: z.literal("EXPORT_FORMAT_CHANGED").nullish(),
      }),
    )
    .default({}),
});

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 86_400_000) + 1;
}

function operationLabel(id: string): string {
  return getOperation(id).label;
}

export interface GestionListItem {
  id: string;
  operationId: string;
  operationLabel: string;
  createdAt: Date;
  dateFrom: string;
  dateTo: string;
  kinds: Kind[];
  progress: RunProgress;
  state: OverallState;
  /** True when all jobs of a running run are still waiting in queue before execution begins. */
  queued: boolean;
  /** Distinct clients included in this run. */
  clientsCount: number;
  /** Client names and CUITs included in this run (for history search; never credentials). */
  searchText: string;
  /** CCMA runs only (null otherwise): period (YYYY-MM) and outputs. */
  ccma: { periodFrom: string; periodTo: string; outputs: CcmaOutputChoice[] } | null;
}

/** Count of public runs currently queued or executing, for the sidebar live badge. */
export async function countActiveGestiones(userId: string): Promise<number> {
  return prisma.operationRun.count({
    where: {
      userId,
      operationType: { in: publicOperationIds() },
      status: { in: ["PENDING", "RUNNING"] },
    },
  });
}

/** The accountant's gestiones, newest first. Internal runs (verify-credential, ...) are excluded. */
export async function listGestiones(userId: string): Promise<GestionListItem[]> {
  const runs = await prisma.operationRun.findMany({
    where: { userId, operationType: { in: publicOperationIds() } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      operationType: true,
      params: true,
      createdAt: true,
      jobs: {
        select: {
          status: true,
          step: true,
          attempts: true,
          error: true,
          clientId: true,
          targetCuit: true,
          client: { select: { name: true, cuit: true } },
        },
      },
    },
  });
  return runs.map((run) => {
    const phases = run.jobs.map((job) => jobPhase(job));
    const params = readParams(run.params);
    const clientIds = new Set<string>();
    const tokens = new Set<string>();
    for (const job of run.jobs) {
      clientIds.add(job.clientId);
      tokens.add(job.client.name);
      tokens.add(job.client.cuit);
      tokens.add(formatCuit(job.client.cuit));
      tokens.add(job.targetCuit);
      tokens.add(formatCuit(job.targetCuit));
    }
    const state = overallState(phases);
    return {
      id: run.id,
      operationId: run.operationType,
      operationLabel: operationLabel(run.operationType),
      createdAt: run.createdAt,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      kinds: params.kinds,
      progress: runProgress(phases),
      state,
      queued: state === "running" && phases.length > 0 && phases.every((p) => p === "queue"),
      clientsCount: clientIds.size,
      searchText: [...tokens].join(" "),
      ccma: readCcmaParams(run.operationType, run.params),
    };
  });
}

export interface GestionKindView {
  kind: Kind;
  state: "done" | "doing" | "wait";
  /** Null until the download finished. */
  count: number | null;
  csvId: string | null;
  xlsxId: string | null;
  /** ARCA's CSV is available but our Excel could not be generated (ARCA changed the format). */
  warning: "EXPORT_FORMAT_CHANGED" | null;
}

/** One PDF of a constancia job: the card of design/constancia-inscripcion/02. */
export interface GestionDocumentView {
  kind: "inscripcion" | "opcion-monotributo";
  title: string;
  state: "done" | "doing" | "wait";
  /** Download id; null until the PDF exists. */
  artifactId: string | null;
  /** ISO date; null when ARCA's page did not show it. */
  validUntil: string | null;
  verifier: string | null;
}

/** The one PDF of a Datos registrales job (design/datos-registrales/02). */
export interface GestionReportView {
  state: "done" | "doing" | "wait";
  /** Download id; null until the PDF exists or once retention deleted it. */
  artifactId: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  /** Buenos Aires ISO date the retention cleanup may delete the PDF. */
  deleteAfter: string | null;
}

/** One file of a finished CCMA job (design/ccma/04-gestion-ccma.html): Excel first, then PDF. */
export interface GestionCcmaFileView {
  output: CcmaOutputChoice;
  artifactId: string;
  fileName: string;
  sizeBytes: number;
  /** Buenos Aires ISO date the retention cleanup may delete the file. */
  deleteAfter: string | null;
}

export interface GestionJobView {
  id: string;
  clientId: string;
  clientName: string;
  personName: string;
  /** Formatted CUIT of the person. */
  cuit: string;
  targetCuit: string;
  own: boolean;
  phase: Phase;
  /** The failure message, when the job failed. */
  error: string | null;
  /** Back in the queue for another attempt after ARCA did not answer. */
  retrying: boolean;
  retryable: boolean;
  advice: "clave" | "relations" | null;
  kinds: GestionKindView[];
  /** Constancia runs only (empty otherwise): Inscripción first, then Opción - Monotributo. */
  documents: GestionDocumentView[];
  /** Datos registrales runs only (null otherwise and for failed jobs): the job's PDF. */
  report: GestionReportView | null;
  /** CCMA runs only: the person has no cuenta corriente in ARCA (NO_CCMA), shown «Sin CCMA». */
  noCcma: boolean;
  /** CCMA runs only (empty otherwise): the finished job's Excel and PDF. */
  ccmaFiles: GestionCcmaFileView[];
  /** The retention cleanup deleted this job's files; the job and its status stay. */
  filesDeleted: boolean;
  /** ARCA showed this person as monotributista in a finished constancia job. */
  monotributista: boolean;
  /** Informative mismatch between the client's marking and ARCA (S6); the job stays successful. */
  notice: "unmarked" | "marked" | null;
}

export interface GestionDetail {
  id: string;
  operationId: string;
  operationLabel: string;
  createdAt: Date;
  launchedBy: string;
  dateFrom: string;
  dateTo: string;
  days: number;
  kinds: Kind[];
  clients: number;
  jobs: GestionJobView[];
  progress: RunProgress;
  state: OverallState;
  /** Files of the finished jobs: what "Descargar todo (ZIP)" holds. */
  files: number;
  /** Jobs whose files the retention cleanup deleted. */
  filesDeletedJobs: number;
  retryableJobs: number;
  /** CCMA runs only (null otherwise). */
  ccma: {
    periodFrom: string;
    periodTo: string;
    months: number;
    outputs: CcmaOutputChoice[];
    /** Distinct fechas de cálculo (ISO) of the finished jobs, sorted. */
    calculationDates: string[];
  } | null;
}

const DOCUMENT_TITLES = {
  inscripcion: "Inscripción",
  "opcion-monotributo": "Opción - Monotributo",
} as const;

const constanciaResultSchema = z.object({ monotributista: z.boolean() });

/** A gestión of the accountant, or null (also for another accountant's and internal runs). */
export async function getGestion(userId: string, runId: string): Promise<GestionDetail | null> {
  const run = await prisma.operationRun.findFirst({
    where: { id: runId, userId, operationType: { in: publicOperationIds() } },
    select: {
      id: true,
      operationType: true,
      params: true,
      createdAt: true,
      user: { select: { name: true } },
      jobs: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          clientId: true,
          targetCuit: true,
          status: true,
          step: true,
          attempts: true,
          error: true,
          errorCode: true,
          result: true,
          filesDeletedAt: true,
          client: { select: { name: true, cuit: true, ivaCondition: true } },
          artifacts: {
            select: { id: true, kind: true, fileName: true, sizeBytes: true, deleteAfter: true },
          },
          registrationCertificates: {
            select: {
              artifactId: true,
              kind: true,
              validUntil: true,
              verifier: true,
              monotributista: true,
            },
          },
        },
      },
    },
  });
  if (!run) return null;

  const representees = await prisma.clientRepresentee.findMany({
    where: { clientId: { in: [...new Set(run.jobs.map((j) => j.clientId))] } },
    select: { clientId: true, cuit: true, name: true },
  });
  const nameOf = new Map(representees.map((r) => [`${r.clientId}:${r.cuit}`, r.name]));

  const isConstancia = run.operationType === CONSTANCIA_INSCRIPCION_OPERATION;
  const isDatosRegistrales = run.operationType === DATOS_REGISTRALES_OPERATION;
  const isCcma = run.operationType === CCMA_OPERATION;
  const usesErrorCode = isConstancia || isDatosRegistrales || isCcma;
  const ccmaParams = readCcmaParams(run.operationType, run.params);
  const calculationDates = new Set<string>();
  const params = readParams(run.params);
  let files = 0;
  const jobs = run.jobs.map((job): GestionJobView => {
    const phase = jobPhase(job);
    const own = job.targetCuit === job.client.cuit;
    const counts = resultSchema.safeParse(job.result);
    let documents: GestionDocumentView[] = [];
    let monotributista = false;
    let notice: GestionJobView["notice"] = null;
    if (isConstancia && phase === "done") {
      const certs = [...job.registrationCertificates].sort(
        (a, b) => Number(a.kind !== "INSCRIPCION") - Number(b.kind !== "INSCRIPCION"),
      );
      documents = certs.map((cert) => ({
        kind: cert.kind === "INSCRIPCION" ? "inscripcion" : "opcion-monotributo",
        title:
          cert.kind === "INSCRIPCION"
            ? DOCUMENT_TITLES.inscripcion
            : DOCUMENT_TITLES["opcion-monotributo"],
        state: "done",
        artifactId: cert.artifactId,
        validUntil: cert.validUntil?.toISOString().slice(0, 10) ?? null,
        verifier: cert.verifier,
      }));
      files += documents.filter((doc) => doc.artifactId !== null).length;
      const stored = constanciaResultSchema.safeParse(job.result);
      monotributista = stored.success
        ? stored.data.monotributista
        : certs.some((cert) => cert.monotributista);
      notice = constanciaMismatch({
        own,
        marked: job.client.ivaCondition === "MONOTRIBUTISTA",
        arca: monotributista,
      });
    } else if (isConstancia && phase !== "fail") {
      documents = [
        {
          kind: "inscripcion",
          title: DOCUMENT_TITLES.inscripcion,
          state: phase === "down" ? "doing" : "wait",
          artifactId: null,
          validUntil: null,
          verifier: null,
        },
      ];
    }
    let report: GestionReportView | null = null;
    if (isDatosRegistrales && phase !== "fail") {
      const pdf = job.artifacts.find((a) => a.kind === DATOS_REGISTRALES_PDF_KIND);
      if (phase === "done" && pdf) {
        files += 1;
        report = {
          state: "done",
          artifactId: pdf.id,
          fileName: pdf.fileName,
          sizeBytes: pdf.sizeBytes,
          deleteAfter: pdf.deleteAfter ? buenosAiresToday(pdf.deleteAfter) : null,
        };
      } else {
        report = {
          state: phase === "done" ? "done" : phase === "down" ? "doing" : "wait",
          artifactId: null,
          fileName: null,
          sizeBytes: null,
          deleteAfter: null,
        };
      }
    }
    const ccmaFiles: GestionCcmaFileView[] = [];
    if (isCcma && phase === "done") {
      for (const output of ["xlsx", "pdf"] as const) {
        const file = job.artifacts.find((a) => a.kind === CCMA_KINDS[output]);
        if (!file) continue;
        ccmaFiles.push({
          output,
          artifactId: file.id,
          fileName: file.fileName,
          sizeBytes: file.sizeBytes,
          deleteAfter: file.deleteAfter ? buenosAiresToday(file.deleteAfter) : null,
        });
      }
      files += ccmaFiles.length;
      const stored = ccmaResultSchema.safeParse(job.result);
      if (stored.success) calculationDates.add(stored.data.calculationDate);
    }
    const kinds: GestionKindView[] =
      phase === "fail" || isConstancia || isDatosRegistrales || isCcma
        ? []
        : params.kinds.map((kind) => {
            const artifactOf = (suffix: "csv" | "xlsx") =>
              job.artifacts.find((a) => a.kind === `mis-comprobantes-${kind}-${suffix}`)?.id ??
              null;
            if (phase === "done") {
              const csvId = artifactOf("csv");
              const xlsxId = artifactOf("xlsx");
              files += Number(csvId !== null) + Number(xlsxId !== null);
              const stored = counts.success ? counts.data.kinds[kind] : undefined;
              return {
                kind,
                state: "done",
                count: stored?.count ?? null,
                csvId,
                xlsxId,
                warning: stored?.warning ?? null,
              };
            }
            return {
              kind,
              state: phase === "down" ? "doing" : "wait",
              count: null,
              csvId: null,
              xlsxId: null,
              warning: null,
            };
          });
    const failed = phase === "fail";
    return {
      id: job.id,
      clientId: job.clientId,
      clientName: job.client.name,
      personName: own
        ? job.client.name
        : (nameOf.get(`${job.clientId}:${job.targetCuit}`) ?? `CUIT ${formatCuit(job.targetCuit)}`),
      cuit: formatCuit(job.targetCuit),
      targetCuit: job.targetCuit,
      own,
      phase,
      error: failed ? (job.error ?? "El trabajo no se pudo completar") : null,
      retrying: job.status === "QUEUED" && job.attempts > 0,
      retryable: failed && isRetryableFailure(job.error, job.errorCode),
      advice: failed ? failureAdvice(job.error, usesErrorCode ? job.errorCode : null) : null,
      kinds,
      documents,
      report,
      noCcma: isCcma && ccmaJobState({ phase, errorCode: job.errorCode }) === "no-ccma",
      ccmaFiles,
      filesDeleted: job.filesDeletedAt !== null,
      monotributista,
      notice,
    };
  });
  const phases = jobs.map((job) => job.phase);
  return {
    id: run.id,
    operationId: run.operationType,
    operationLabel: operationLabel(run.operationType),
    createdAt: run.createdAt,
    launchedBy: run.user.name,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    days: daysBetween(params.dateFrom, params.dateTo),
    kinds: params.kinds,
    clients: new Set(jobs.map((job) => job.clientId)).size,
    jobs,
    progress: runProgress(phases),
    state: overallState(phases),
    files,
    filesDeletedJobs: jobs.filter((job) => job.filesDeleted).length,
    retryableJobs: jobs.filter((job) => job.retryable).length,
    ccma: ccmaParams
      ? {
          ...ccmaParams,
          months: ccmaMonthCount(ccmaParams),
          calculationDates: [...calculationDates].sort(),
        }
      : null,
  };
}
