import "server-only";
import { ccma, CCMA_OUTPUTS } from "@arquita/arca/operations/ccma";
import { z } from "zod";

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
