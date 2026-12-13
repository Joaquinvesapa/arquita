// Pure date math, no imports from @gestion-arca/arca: the "Nueva gestión" form (a client
// component) uses it, and the package index pulls Node-only modules into the browser bundle.

export interface PeriodPreset {
  id: "mes" | "tri" | "anio" | "12m";
  label: string;
  /** YYYY-MM-DD */
  from: string;
  /** YYYY-MM-DD */
  to: string;
}

const DAY_MS = 86_400_000;

function parse(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}

function format(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The day before `today` (YYYY-MM-DD): ARCA has data up to yesterday. */
export function yesterdayOf(today: string): string {
  return format(parse(today) - DAY_MS);
}

/** First day of the month that is `monthsBack` months before the month of `today`. */
function firstOfMonth(today: string, monthsBack: number): string {
  const [year, month] = today.split("-").map(Number) as [number, number];
  return format(Date.UTC(year, month - 1 - monthsBack, 1));
}

/** The shortcuts offered next to the period fields, relative to today in Buenos Aires. */
export function periodPresets(today: string): PeriodPreset[] {
  const thisMonth = firstOfMonth(today, 0);
  const lastMonthEnd = format(parse(thisMonth) - DAY_MS);
  const lastYear = Number(today.slice(0, 4)) - 1;
  const yesterday = yesterdayOf(today);
  return [
    { id: "mes", label: "Mes anterior", from: firstOfMonth(today, 1), to: lastMonthEnd },
    { id: "tri", label: "Últimos 3 meses", from: firstOfMonth(today, 3), to: lastMonthEnd },
    {
      id: "anio",
      label: `Año calendario ${lastYear}`,
      from: `${lastYear}-01-01`,
      to: `${lastYear}-12-31`,
    },
    // 365 days counting both ends, the longest period ARCA accepts.
    {
      id: "12m",
      label: "Últimos 12 meses",
      from: format(parse(yesterday) - 364 * DAY_MS),
      to: yesterday,
    },
  ];
}

/** Days of the period counting both ends (negative when `from` is after `to`); null for an invalid date. */
export function inclusiveDays(from: string, to: string): number | null {
  const valid = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && format(parse(iso)) === iso;
  if (!valid(from) || !valid(to)) return null;
  return (parse(to) - parse(from)) / DAY_MS + 1;
}
