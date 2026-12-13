import { z } from "zod";

export const MIS_COMPROBANTES_KINDS = ["emitidos", "recibidos"] as const;
export type MisComprobantesKind = (typeof MIS_COMPROBANTES_KINDS)[number];

/**
 * Longest period ARCA's picker accepts, counting both ends (e.g. 2025-12-03 to
 * 2026-12-02 is 365 days). The picker's own `maxSpan` of 365 days measures the
 * difference between the dates, which would also allow 366 inclusive days; we
 * stay one day under it so the boundary never depends on that detail.
 */
export const MAX_PERIOD_DAYS = 365;

export const PERIOD_MESSAGES = {
  tooLong: `El período no puede superar los ${MAX_PERIOD_DAYS} días`,
  afterYesterday: "La fecha hasta tiene que ser como máximo ayer",
  fromAfterTo: "La fecha desde no puede ser posterior a la fecha hasta",
} as const;

const DAY_MS = 86_400_000;

function isoDateToUtcMs(value: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date.getTime() : undefined;
}

/** Today's date (YYYY-MM-DD) in Argentina, where ARCA's "yesterday" is decided. */
export function buenosAiresToday(now: Date = new Date()): string {
  // The en-CA locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface PeriodIssue {
  field: "dateFrom" | "dateTo";
  /** Spanish, ready to show to the accountant. */
  message: string;
}

/**
 * Checks the period rules and returns the issues (empty when valid), so the app
 * can show the same messages as the worker. `today` is the current date in
 * Buenos Aires as YYYY-MM-DD (see buenosAiresToday). Both dates must already be
 * well-formed YYYY-MM-DD strings; anything else is reported as no issue here
 * and rejected by the schema's own date check.
 */
export function validateMisComprobantesPeriod(
  period: { dateFrom: string; dateTo: string },
  today: string,
): PeriodIssue[] {
  const from = isoDateToUtcMs(period.dateFrom);
  const to = isoDateToUtcMs(period.dateTo);
  const now = isoDateToUtcMs(today);
  if (from === undefined || to === undefined || now === undefined) return [];
  const issues: PeriodIssue[] = [];
  if (from > to) {
    issues.push({ field: "dateFrom", message: PERIOD_MESSAGES.fromAfterTo });
  } else if ((to - from) / DAY_MS + 1 > MAX_PERIOD_DAYS) {
    issues.push({ field: "dateFrom", message: PERIOD_MESSAGES.tooLong });
  }
  if (to > now - DAY_MS) issues.push({ field: "dateTo", message: PERIOD_MESSAGES.afterYesterday });
  return issues;
}

const isoDate = z
  .string()
  .refine((value) => isoDateToUtcMs(value) !== undefined, "Fecha inválida (AAAA-MM-DD)");

export const misComprobantesParamsSchema = z
  .object({
    kinds: z
      .array(z.enum(MIS_COMPROBANTES_KINDS))
      .min(1, "Elegí al menos un tipo de comprobante")
      .refine((kinds) => new Set(kinds).size === kinds.length, "Los tipos no pueden repetirse"),
    dateFrom: isoDate,
    dateTo: isoDate,
  })
  .strict()
  .superRefine((params, ctx) => {
    for (const issue of validateMisComprobantesPeriod(params, buenosAiresToday())) {
      ctx.addIssue({ code: "custom", path: [issue.field], message: issue.message });
    }
  });

export type MisComprobantesParams = z.infer<typeof misComprobantesParamsSchema>;
