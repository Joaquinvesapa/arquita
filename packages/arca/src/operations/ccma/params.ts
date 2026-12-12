import { z } from "zod";

import { buenosAiresToday } from "../mis-comprobantes/params.ts";

/** Outputs the accountant can ask for: our Excel and ARCA's printed page. */
export const CCMA_OUTPUTS = ["xlsx", "pdf"] as const;
export type CcmaOutput = (typeof CCMA_OUTPUTS)[number];

/** ARCA shows at most 48 períodos per page, so one PDF holds the whole period (S2). */
export const CCMA_MAX_MONTHS = 48;
/** CCMA rejects a Período Desde before 04/2000 (P02 alert). */
export const CCMA_MIN_PERIOD = "2000-04";

/** Messages copied from the approved launcher (design/ccma/01-configuracion-arriba.html). */
export const CCMA_MESSAGES = {
  beforeMinimum: "El período desde no puede ser anterior a 04/2000.",
  toBeforeFrom: "El período hasta tiene que ser igual o posterior al desde.",
  afterCurrentMonth: (currentMonth: string) =>
    `El período hasta no puede ser posterior a ${currentMonth}.`,
  tooLong: (months: number) =>
    `El período puede abarcar hasta 48 meses y elegiste ${months}. Acortalo o hacé otra gestión para el resto.`,
  noOutputs: "Elegí al menos una: Excel, PDF de ARCA o los dos.",
  duplicateOutputs: "Las salidas no pueden repetirse",
  invalidPeriod: "Período inválido (AAAA-MM)",
} as const;

const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Months since year 0 for a "YYYY-MM" (or "YYYY-MM-DD") string; undefined when malformed. */
function monthIndex(value: string): number | undefined {
  const match = PERIOD_PATTERN.exec(value.slice(0, 7));
  if (!match || (value.length !== 7 && !/^\d{4}-\d{2}-\d{2}$/.test(value))) return undefined;
  return Number(match[1]) * 12 + Number(match[2]) - 1;
}

const fromIndex = (index: number): string =>
  `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

/** "2026-01" as ARCA writes it: "01/2026". */
export function ccmaPeriodLabel(period: string): string {
  const [year, month] = period.split("-");
  return `${month}/${year}`;
}

/** Months covered by the period, both ends included. */
export function ccmaMonthCount(period: { periodFrom: string; periodTo: string }): number {
  const from = monthIndex(period.periodFrom);
  const to = monthIndex(period.periodTo);
  return from === undefined || to === undefined ? 0 : to - from + 1;
}

export interface CcmaPeriodIssue {
  field: "periodFrom" | "periodTo";
  /** Spanish, ready to show to the accountant. */
  message: string;
}

/**
 * Checks the period rules and returns the first issue (empty when valid), in the launcher's
 * order, so the app shows the same messages as the worker. `today` is the current date in
 * Buenos Aires as YYYY-MM-DD (see buenosAiresToday). Malformed periods are reported as no
 * issue here and rejected by the schema's own format check.
 */
export function validateCcmaPeriod(
  period: { periodFrom: string; periodTo: string },
  today: string,
): CcmaPeriodIssue[] {
  const from = monthIndex(period.periodFrom);
  const to = monthIndex(period.periodTo);
  const now = monthIndex(today);
  if (from === undefined || to === undefined || now === undefined) return [];
  const months = to - from + 1;
  if (from < monthIndex(CCMA_MIN_PERIOD)!) {
    return [{ field: "periodFrom", message: CCMA_MESSAGES.beforeMinimum }];
  }
  if (to < from) return [{ field: "periodTo", message: CCMA_MESSAGES.toBeforeFrom }];
  if (to > now) {
    const current = ccmaPeriodLabel(fromIndex(now));
    return [{ field: "periodTo", message: CCMA_MESSAGES.afterCurrentMonth(current) }];
  }
  if (months > CCMA_MAX_MONTHS) {
    return [{ field: "periodFrom", message: CCMA_MESSAGES.tooLong(months) }];
  }
  return [];
}

export interface CcmaPeriodPreset {
  id: "12" | "year" | "prev" | "48";
  label: string;
  periodFrom: string;
  periodTo: string;
}

/** The launcher's quick choices, relative to the current month in Buenos Aires. */
export function ccmaPeriodPresets(today: string): CcmaPeriodPreset[] {
  const now = monthIndex(today);
  if (now === undefined) return [];
  const year = Math.floor(now / 12);
  return [
    {
      id: "12",
      label: "Últimos 12 meses",
      periodFrom: fromIndex(now - 11),
      periodTo: fromIndex(now),
    },
    { id: "year", label: "Este año", periodFrom: `${year}-01`, periodTo: fromIndex(now) },
    { id: "prev", label: "Año anterior", periodFrom: `${year - 1}-01`, periodTo: `${year - 1}-12` },
    {
      id: "48",
      label: "Últimos 48 meses",
      periodFrom: fromIndex(now - 47),
      periodTo: fromIndex(now),
    },
  ];
}

const period = z.string().regex(PERIOD_PATTERN, CCMA_MESSAGES.invalidPeriod);

export const ccmaParamsSchema = z
  .object({
    periodFrom: period,
    periodTo: period,
    outputs: z
      .array(z.enum(CCMA_OUTPUTS))
      .min(1, CCMA_MESSAGES.noOutputs)
      .refine(
        (outputs) => new Set(outputs).size === outputs.length,
        CCMA_MESSAGES.duplicateOutputs,
      ),
  })
  .strict()
  .superRefine((params, ctx) => {
    for (const issue of validateCcmaPeriod(params, buenosAiresToday())) {
      ctx.addIssue({ code: "custom", path: [issue.field], message: issue.message });
    }
  });

export type CcmaParams = z.infer<typeof ccmaParamsSchema>;
