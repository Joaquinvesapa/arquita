import "server-only";
import { ccma, CCMA_KINDS, CCMA_OUTPUTS } from "@arquita/arca/operations/ccma";
import { z } from "zod";

import type { GestionJobFile, GestionJobView } from "@/lib/gestiones";

import type { GestionServer } from "../types.ts";
import { holdsCcma } from "./meta.ts";
import { ccmaOutputsLabel, ccmaPeriodText, type CcmaOutputChoice } from "./run.ts";

/**
 * Issues of the CCMA schema whose message is our Spanish copy (period rules, outputs): shown
 * as is. Any other issue (unknown key, wrong type, unknown output) is a generic bad input.
 */
const COPY_ISSUES: ReadonlySet<string> = new Set(["custom", "too_small", "invalid_format"]);

const storedParamsSchema = z.object({
  periodFrom: z.string(),
  periodTo: z.string(),
  outputs: z.array(z.enum(CCMA_OUTPUTS)),
});

/** A run's period and outputs; null when its params cannot be read. */
export function readParams(
  value: unknown,
): { periodFrom: string; periodTo: string; outputs: CcmaOutputChoice[] } | null {
  const parsed = storedParamsSchema.safeParse(value);
  if (!parsed.success) return null;
  const { periodFrom, periodTo, outputs } = parsed.data;
  return { periodFrom, periodTo, outputs: [...outputs] };
}

const resultSchema = z.object({ calculationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

/** One file of a finished job (design/ccma/04-gestion-ccma.html). */
export type CcmaFileView = GestionJobFile & { output: CcmaOutputChoice };

/** The files of a finished job: Excel first, then PDF. */
export function readFiles(job: GestionJobView): CcmaFileView[] {
  if (job.phase !== "done") return [];
  return (["xlsx", "pdf"] as const).flatMap((output) => {
    const file = job.files.find(({ kind }) => kind === CCMA_KINDS[output]);
    return file ? [{ ...file, output }] : [];
  });
}

/** Distinct fechas de cálculo (ISO) of the finished jobs, sorted. */
export function readCalculationDates(jobs: readonly GestionJobView[]): string[] {
  const dates = jobs
    .filter((job) => job.phase === "done")
    .map((job) => resultSchema.safeParse(job.result).data?.calculationDate)
    .filter((date) => date !== undefined);
  return [...new Set(dates)].sort();
}

export const ccmaServer: GestionServer = {
  id: ccma.id,
  holdsService: holdsCcma,
  badPerson: "Alguna de las personas elegidas no se puede usar para el CCMA.",
  // The operation's own schema is strict (anything else is refused); its Spanish messages
  // (48 months, no outputs, ...) reach the accountant as is.
  readSent: (sent) => {
    const params = ccma.paramsSchema.safeParse(sent);
    if (params.success) return { params: params.data };
    const { issues } = params.error;
    const copy = issues.every((issue) => COPY_ISSUES.has(issue.code));
    return { error: (copy ? issues[0]?.message : undefined) ?? null };
  },
  describeRun: (stored) => {
    const params = readParams(stored);
    // Unreadable params: nothing to say about the run.
    if (!params) return { gets: "", period: null, scope: "", search: ["", ""] };
    const gets = ccmaOutputsLabel(params.outputs);
    const period = ccmaPeriodText(params.periodFrom, params.periodTo);
    return { gets, period, scope: `${period} · ${gets}`, search: ["", `${gets} ${period}`] };
  },
};
