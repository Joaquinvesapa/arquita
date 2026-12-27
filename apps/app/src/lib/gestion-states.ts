// Pure helpers for the gestiones list and detail. No imports from @arquita/arca.
import type { PersonConstancia } from "../gestiones/constancia-inscripcion/vigencia.ts";
import type { FormClient, FormPerson } from "./gestion-form.ts";

export type JobStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";
export type JobStep = "WAITING" | "LOGIN" | "OPERATION" | null;

/** The artboard's job states (design/mis-comprobantes/05-gestiones.html). */
export type Phase = "queue" | "turn" | "login" | "down" | "done" | "fail";

export const PHASES: readonly Phase[] = ["queue", "turn", "login", "down", "done", "fail"];

export const PHASE_LABELS: Record<Phase, string> = {
  queue: "En cola",
  turn: "Esperando turno",
  login: "Ingresando a ARCA",
  down: "Descargando",
  done: "Listo",
  fail: "Falló",
};

export interface JobProgressInput {
  status: JobStatus;
  step: JobStep;
  attempts: number;
  error: string | null;
}

export function jobPhase(job: JobProgressInput): Phase {
  switch (job.status) {
    case "SUCCEEDED":
      return "done";
    case "FAILED":
    case "CANCELLED":
      return "fail";
    case "RUNNING":
      if (job.step === "LOGIN") return "login";
      if (job.step === "OPERATION") return "down";
      return "turn";
    case "QUEUED":
      // Back in the queue for another attempt: it waits for its turn to try again.
      return job.attempts > 0 ? "turn" : "queue";
  }
}

export interface RunProgress {
  total: number;
  done: number;
  failed: number;
  active: number;
}

export function runProgress(phases: readonly Phase[]): RunProgress {
  const done = phases.filter((p) => p === "done").length;
  const failed = phases.filter((p) => p === "fail").length;
  return { total: phases.length, done, failed, active: phases.length - done - failed };
}

export type OverallState = "running" | "completed" | "partial" | "failed";

export function overallState(phases: readonly Phase[]): OverallState {
  const { total, done, failed, active } = runProgress(phases);
  if (total === 0 || active > 0) return "running";
  if (failed === 0) return "completed";
  return done === 0 ? "failed" : "partial";
}

export const OVERALL_LABELS: Record<OverallState, string> = {
  running: "En curso",
  completed: "Completada",
  partial: "Terminó con fallas",
  failed: "Falló",
};

export function countByPhase(phases: readonly Phase[]): Record<Phase | "all", number> {
  const counts: Record<Phase | "all", number> = {
    all: phases.length,
    queue: 0,
    turn: 0,
    login: 0,
    down: 0,
    done: 0,
    fail: 0,
  };
  for (const phase of phases) counts[phase] += 1;
  return counts;
}

/** Codes the app writes itself on a failed job (the worker writes ArcaErrorCode or these). */
export const ENQUEUE_FAILED_CODE = "ENQUEUE_FAILED";
export const STALE_CODE = "STALE";

/** Failures a new attempt can fix by itself: an ARCA outage, a browser crash, an interruption. */
const RETRYABLE_CODES: ReadonlySet<string> = new Set([
  "ARCA_UNAVAILABLE",
  "BROWSER_CRASHED",
  "INTERRUPTED",
  ENQUEUE_FAILED_CODE,
]);

/**
 * Jobs failed before `errorCode` existed have a null code: for those only, the message of
 * the errors in @arquita/arca (ARCA_UNAVAILABLE, BROWSER_CRASHED) and of the enqueue
 * failure decides.
 */
export const ENQUEUE_FAILED_MESSAGE = "No pudimos poner el trabajo en la cola. Probá de nuevo.";
const LEGACY_RETRYABLE_MESSAGES = [
  /^ARCA no está respondiendo/,
  /^El navegador se cerró inesperadamente/,
  new RegExp(`^${ENQUEUE_FAILED_MESSAGE}`),
];

/** True for failures that a new attempt can fix by itself; decided by code, never by text. */
export function isRetryableFailure(error: string | null, errorCode: string | null = null): boolean {
  if (errorCode !== null) return RETRYABLE_CODES.has(errorCode);
  return error !== null && LEGACY_RETRYABLE_MESSAGES.some((pattern) => pattern.test(error));
}

/**
 * Where the accountant fixes a failure that retrying cannot fix. A code that names the cause
 * ("the person lacks the service") decides first; otherwise the message does.
 */
export function failureAdvice(
  error: string | null,
  errorCode: string | null = null,
): "clave" | "relations" | null {
  if (errorCode === "SERVICE_NOT_ENABLED" || errorCode === "PERSON_NOT_AVAILABLE") {
    return "relations";
  }
  if (errorCode === "INVALID_CREDENTIALS") return "clave";
  if (error === null) return null;
  if (error.startsWith("ARCA rechazó el CUIT o la clave")) return "clave";
  if (error.startsWith("ARCA no lista a esta persona")) return "relations";
  return null;
}

/**
 * The row's detail line under the state badge: only what the badge does not say (an
 * automatic retry or the failure reason); null otherwise.
 */
export function jobMessage(phase: Phase, retrying: boolean, error: string | null): string | null {
  if (phase === "fail") return error;
  if (phase === "turn" && retrying) return "ARCA no respondió: se reintenta solo en unos minutos.";
  return null;
}

/** "1 cliente", "3 clientes". */
export function clientsText(count: number): string {
  return `${count} ${count === 1 ? "cliente" : "clientes"}`;
}

/** "2026-11-01" -> "01/11/2026". */
export function isoToDisplay(iso: string): string {
  const [year, month, day] = iso.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
}

/** A person of "Nueva gestión" with what the constancia launcher needs, computed on the server. */
export interface LauncherPersonExtras {
  /** Holds the "Sistema registral" service (the own person always does). */
  registral: boolean;
  /** Can be chosen for CCMA: the own person always, a represented one holding the service. */
  ccma: boolean;
  /** Shows the "Monotributista" pill. */
  monotributista: boolean;
  /** Why: the client's marking or a previous constancia. */
  monotributistaWhy: "marked" | "constancia" | null;
  constancia: PersonConstancia;
}

export type LauncherPerson = FormPerson & LauncherPersonExtras;

/** A client of "Nueva gestión": every person carries the constancia data next to `hasService`. */
export type LauncherClient = Omit<FormClient, "persons"> & { persons: LauncherPerson[] };
