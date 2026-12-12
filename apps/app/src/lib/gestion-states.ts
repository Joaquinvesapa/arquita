// Pure helpers for the gestiones list and detail. No imports from @gestion-arca/arca.
import type { FormClient, FormPerson } from "./gestion-form.ts";

/** Id of the constancia operation (same string as CONSTANCIA_INSCRIPCION_OPERATION in @gestion-arca/arca). */
export const CONSTANCIA_OPERATION_ID = "constancia-inscripcion";

/** Id of the Datos registrales operation (same string as DATOS_REGISTRALES_OPERATION in @gestion-arca/arca). */
export const DATOS_REGISTRALES_OPERATION_ID = "datos-registrales";

/** Id of the CCMA operation (same string as CCMA_OPERATION in @gestion-arca/arca). */
export const CCMA_OPERATION_ID = "ccma";

/**
 * Operations that run inside ARCA's Sistema registral: they share the person rule (the own
 * person and the represented ones holding "Sistema registral"), take no period and print PDFs.
 */
export function isRegistralOperation(operationId: string): boolean {
  return operationId === CONSTANCIA_OPERATION_ID || operationId === DATOS_REGISTRALES_OPERATION_ID;
}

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

/** Label of a job's phase; the Sistema registral operations print a PDF where Mis Comprobantes downloads. */
export function phaseLabel(phase: Phase, operation?: string): string {
  if (phase === "down" && operation === CCMA_OPERATION_ID) return "Calculando la deuda";
  return phase === "down" && operation !== undefined && isRegistralOperation(operation)
    ? "Generando PDF"
    : PHASE_LABELS[phase];
}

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
 * the errors in @gestion-arca/arca (ARCA_UNAVAILABLE, BROWSER_CRASHED) and of the enqueue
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

export function kindsLabel(kinds: readonly string[]): string {
  const titles = kinds.map((kind) => (kind === "emitidos" ? "Emitidos" : "Recibidos"));
  if (titles.length === 2) return "Emitidos y recibidos";
  return titles[0] ?? "";
}

/** What a job in progress is doing, for the row's detail line; null when there is nothing to add. */
export function jobMessage(
  phase: Phase,
  retrying: boolean,
  error: string | null,
  operation?: string,
): string | null {
  switch (phase) {
    case "queue":
      return "En cola. Entra a ARCA cuando le toque su turno.";
    case "turn":
      return retrying
        ? "ARCA no respondió: se reintenta solo en unos minutos."
        : "Esperando su turno: hacemos una pausa antes de entrar a ARCA.";
    case "login":
      return "Entrando a ARCA con la clave guardada.";
    case "down":
      if (operation === CONSTANCIA_OPERATION_ID) {
        return "Imprimiendo la constancia de ARCA. Si es monotributista, sigue con la de Opción.";
      }
      if (operation === DATOS_REGISTRALES_OPERATION_ID) return "Esperando el reporte de ARCA…";
      if (operation === CCMA_OPERATION_ID) return "Calculando la deuda en ARCA…";
      return "Descargando los comprobantes del período.";
    case "done":
      return null;
    case "fail":
      return error;
  }
}

/** "2026-11-01" -> "01/11/2026". */
export function isoToDisplay(iso: string): string {
  const [year, month, day] = iso.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
}

// ---------------------------------------------------------------------------------------
// Constancia de inscripción (design/constancia-inscripcion)
// ---------------------------------------------------------------------------------------

/** "Vence pronto": this many days or fewer before the vigencia ends (S7). */
export const CONSTANCIA_SOON_DAYS = 7;

export type ConstanciaStatus = "never" | "expired" | "soon" | "ok";

export interface PersonConstancia {
  status: ConstanciaStatus;
  /** ISO date the latest constancia is valid until; null when there is none. */
  validUntil: string | null;
  /** Days from today to validUntil (negative once expired); null when there is none. */
  daysLeft: number | null;
}

const dayNumber = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/**
 * Status of a person's latest Inscripción from its `validUntil` and today's date in Buenos
 * Aires (both ISO). Valid through the whole validUntil day; "soon" from 7 days before it.
 */
export function constanciaStatus(validUntil: string | null, today: string): PersonConstancia {
  if (validUntil === null) return { status: "never", validUntil: null, daysLeft: null };
  const daysLeft = dayNumber(validUntil) - dayNumber(today);
  const status: ConstanciaStatus =
    daysLeft < 0 ? "expired" : daysLeft <= CONSTANCIA_SOON_DAYS ? "soon" : "ok";
  return { status, validUntil, daysLeft };
}

/**
 * Informative notice when the client's marking differs from what ARCA showed. Only the
 * client's own person can be marked (`ivaCondition`); represented persons never warn.
 */
export function constanciaMismatch(input: {
  own: boolean;
  marked: boolean;
  arca: boolean;
}): "unmarked" | "marked" | null {
  if (!input.own || input.marked === input.arca) return null;
  return input.arca ? "unmarked" : "marked";
}

export const CONSTANCIA_STATUS_LABELS: Record<ConstanciaStatus, string> = {
  never: "Nunca descargada",
  expired: "Vencida",
  soon: "Vence pronto",
  ok: "Vigente",
};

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

const SEVERITY: Record<ConstanciaStatus, number> = { never: 4, expired: 3, soon: 2, ok: 1 };

/** The worst of several persons' constancias (a client's status is its worst person); null when none. */
export function worstConstancia(list: readonly PersonConstancia[]): PersonConstancia | null {
  let worst: PersonConstancia | null = null;
  for (const item of list) {
    if (!worst || SEVERITY[item.status] > SEVERITY[worst.status]) worst = item;
  }
  return worst;
}

/** The small line under the status badge: when it expires, or expired. */
export function constanciaNote(constancia: PersonConstancia): string {
  const { status, validUntil, daysLeft } = constancia;
  if (validUntil === null || daysLeft === null) return "";
  const date = isoToDisplay(validUntil);
  switch (status) {
    case "never":
      return "";
    case "expired":
      return `Venció el ${date}`;
    case "soon":
      return `Vigente hasta el ${date} (${daysLeft === 0 ? "hoy" : `${daysLeft} ${daysLeft === 1 ? "día" : "días"}`})`;
    case "ok":
      return `Hasta el ${date}`;
  }
}

/**
 * Provisional estimate for the constancia (design/constancia-inscripcion/01): 45-120 s between
 * clients plus 20-60 s per person, doubled at most for the second PDF of a monotributista.
 */
export function estimateConstanciaSeconds(input: {
  clients: number;
  persons: number;
}): { low: number; high: number } | null {
  if (input.clients < 1) return null;
  return {
    low: (input.clients - 1) * 45 + input.persons * 20,
    high: (input.clients - 1) * 120 + input.persons * 60 * 2,
  };
}

/**
 * Provisional estimate for Datos registrales (design/datos-registrales/01): 45-120 s between
 * clients plus 20-60 s per person, one PDF each.
 */
export function estimateDatosRegistralesSeconds(input: {
  clients: number;
  persons: number;
}): { low: number; high: number } | null {
  if (input.clients < 1) return null;
  return {
    low: (input.clients - 1) * 45 + input.persons * 20,
    high: (input.clients - 1) * 120 + input.persons * 60,
  };
}

/** Title shown for an operation: the Sistema registral ones read as the artboards name them. */
export function operationTitle(id: string, label: string): string {
  if (id === CONSTANCIA_OPERATION_ID) return "Constancia de inscripción";
  if (id === DATOS_REGISTRALES_OPERATION_ID) return "Datos registrales";
  if (id === CCMA_OPERATION_ID) return "CCMA";
  return label;
}

// ---------------------------------------------------------------------------------------
// CCMA (design/ccma/01-configuracion-arriba.html and 04-gestion-ccma.html)
// ---------------------------------------------------------------------------------------

/** What the accountant can get per person (same values as CCMA_OUTPUTS in @gestion-arca/arca). */
export type CcmaOutputChoice = "xlsx" | "pdf";

export const CCMA_OUTPUT_LABELS: Record<CcmaOutputChoice, string> = {
  xlsx: "Excel",
  pdf: "PDF de ARCA",
};

/** "Excel + PDF de ARCA", always in that order; "Sin salida" when none is chosen. */
export function ccmaOutputsLabel(outputs: readonly CcmaOutputChoice[]): string {
  const labels = (["xlsx", "pdf"] as const)
    .filter((output) => outputs.includes(output))
    .map((output) => CCMA_OUTPUT_LABELS[output]);
  return labels.length > 0 ? labels.join(" + ") : "Sin salida";
}

/** "2026-01" -> "01/2026". */
function monthToDisplay(period: string): string {
  const [year, month] = period.split("-");
  return year && month ? `${month}/${year}` : "—";
}

/** "01/2026 a 12/2026". */
export function ccmaPeriodText(periodFrom: string, periodTo: string): string {
  return `${monthToDisplay(periodFrom)} a ${monthToDisplay(periodTo)}`;
}

export function ccmaMonthsText(months: number): string {
  return `${months} ${months === 1 ? "mes" : "meses"}`;
}

/** The jobs' fechas de cálculo (ISO): one date, or the first and last when they differ. */
export function ccmaCalculationText(dates: readonly string[]): string | null {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort();
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  return first === last ? isoToDisplay(first) : `${isoToDisplay(first)} a ${isoToDisplay(last)}`;
}

/** The code the worker writes when ARCA shows no cuenta corriente for the person. */
export const NO_CCMA_CODE = "NO_CCMA";

/** A CCMA job as the artboard names it: a NO_CCMA failure is «Sin CCMA», not «Fallido». */
export type CcmaJobState = Phase | "no-ccma";

export function ccmaJobState(job: { phase: Phase; errorCode: string | null }): CcmaJobState {
  return job.phase === "fail" && job.errorCode === NO_CCMA_CODE ? "no-ccma" : job.phase;
}

export const CCMA_STATE_LABELS = {
  done: "Completado",
  fail: "Fallido",
  "no-ccma": "Sin CCMA",
} as const;

export const NO_CCMA_NOTE =
  "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo en el período elegido. No hay archivos que bajar.";

export interface CcmaStateCounts {
  all: number;
  done: number;
  fail: number;
  "no-ccma": number;
  active: number;
}

export function countCcmaStates(
  jobs: readonly { phase: Phase; errorCode: string | null }[],
): CcmaStateCounts {
  const counts: CcmaStateCounts = { all: jobs.length, done: 0, fail: 0, "no-ccma": 0, active: 0 };
  for (const job of jobs) {
    const state = ccmaJobState(job);
    if (state === "done" || state === "fail" || state === "no-ccma") counts[state] += 1;
    else counts.active += 1;
  }
  return counts;
}

/** "3 completados · 1 fallido · 1 sin CCMA": the Trabajos line of the summary. */
export function ccmaCountsText(counts: CcmaStateCounts): string {
  const parts: string[] = [];
  if (counts.done > 0) {
    parts.push(`${counts.done} ${counts.done === 1 ? "completado" : "completados"}`);
  }
  if (counts.fail > 0) parts.push(`${counts.fail} ${counts.fail === 1 ? "fallido" : "fallidos"}`);
  if (counts["no-ccma"] > 0) parts.push(`${counts["no-ccma"]} sin CCMA`);
  if (counts.active > 0) parts.push(`${counts.active} en curso`);
  return parts.join(" · ");
}

/** ARCA's name for the service starts with "CCMA" (compared ignoring case and spacing). */
export const CCMA_SERVICE = "CCMA";

/** True when ARCA lists the CCMA service among a represented person's services. */
export function holdsCcma(services: readonly string[]): boolean {
  return services.some((service) => {
    const name = service.trim().replace(/\s+/g, " ").toUpperCase();
    return name === CCMA_SERVICE || name.startsWith(`${CCMA_SERVICE} `);
  });
}
