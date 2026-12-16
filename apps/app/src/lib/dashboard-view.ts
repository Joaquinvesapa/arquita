// Pure view rules of the home dashboard (design/panel-inicio/03-lanzar-desde-el-panel.html).

const TIME_ZONE = "America/Argentina/Buenos_Aires";

const isoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dayMonth = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
});

function dayNumber(date: Date): number {
  return Date.parse(`${isoDay.format(date)}T00:00:00Z`) / 86_400_000;
}

/** «hoy», «ayer», «12 dic» or «3 nov 2025» for a service's last gestión; null if it never ran. */
export function lastRunText(last: Date | null, now: Date): string | null {
  if (!last) return null;
  const days = dayNumber(now) - dayNumber(last);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  const text = dayMonth.format(last).replace(".", "");
  const sameYear = isoDay.format(last).slice(0, 4) === isoDay.format(now).slice(0, 4);
  return sameYear ? text : `${text} ${isoDay.format(last).slice(0, 4)}`;
}

/** How many items need review; `onlyId` is set when exactly one does. */
export interface AttentionCount {
  count: number;
  onlyId: string | null;
}

export interface AttentionInput {
  rejectedKeys: AttentionCount;
  untestedKeys: AttentionCount;
  failedRuns: AttentionCount;
}

export interface AttentionItem {
  id: "rejected" | "failed" | "untested";
  label: string;
  count: number;
  href: string;
  tone: "failed" | "running";
}

function hrefFor(base: string, item: AttentionCount): string {
  return item.count === 1 && item.onlyId ? `${base}/${item.onlyId}` : base;
}

/** «Para revisar» rows, most serious first; rows with nothing to review are left out. */
export function attentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [
    {
      id: "rejected",
      label: "Claves rechazadas",
      count: input.rejectedKeys.count,
      href: hrefFor("/clientes", input.rejectedKeys),
      tone: "failed",
    },
    {
      id: "failed",
      label: "Gestiones con fallas",
      count: input.failedRuns.count,
      href: hrefFor("/gestiones", input.failedRuns),
      tone: "failed",
    },
    {
      id: "untested",
      label: "Claves sin probar",
      count: input.untestedKeys.count,
      href: hrefFor("/clientes", input.untestedKeys),
      tone: "running",
    },
  ];
  return items.filter((item) => item.count > 0);
}
