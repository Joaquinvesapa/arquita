// What a CCMA run asks for and how its jobs end, in words (design/ccma/01-configuracion-arriba.html
// and 04-gestion-ccma.html). No imports from @arquita/arca: client components use it.
import { isoToDisplay, type Phase } from "@/lib/gestion-states";

/** What the accountant can get per person (same values as CCMA_OUTPUTS in @arquita/arca). */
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
