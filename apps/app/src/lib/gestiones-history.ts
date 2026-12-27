// Pure filtering and status grouping helpers for the /gestiones run history and redirects.
// Keep free of @arquita/arca imports so client components can import it safely.
import { operationTitle } from "../gestiones/metas.ts";
import type { RunTexts } from "../gestiones/types.ts";
import { clientsText, type OverallState } from "./gestion-states.ts";

export type HistoryStatus = "running" | "queued" | "completed" | "failed";
export type HistoryStatusFilter = "all" | HistoryStatus;

export interface HistoryItemInput {
  id: string;
  operationId: string;
  operationLabel: string;
  state: OverallState;
  queued: boolean;
  searchText: string;
  /** What its gestión says of the run. */
  texts: RunTexts;
}

/** The history row's second line: what the run gets and its clients. */
export function historyDetail({ texts }: { texts: RunTexts }, clientsCount: number): string {
  const clients = clientsText(clientsCount);
  return texts.gets === null ? clients : `${texts.gets} · ${clients}`;
}

/** Maps a run's overall state + queued flag into the history filter buckets. */
export function historyStatusOf(item: Pick<HistoryItemInput, "state" | "queued">): HistoryStatus {
  if (item.state === "running") return item.queued ? "queued" : "running";
  if (item.state === "completed") return "completed";
  return "failed";
}

export function countHistoryStatuses(
  items: readonly Pick<HistoryItemInput, "state" | "queued">[],
): Record<HistoryStatusFilter, number> {
  const counts: Record<HistoryStatusFilter, number> = {
    all: items.length,
    running: 0,
    queued: 0,
    completed: 0,
    failed: 0,
  };
  for (const item of items) {
    counts[historyStatusOf(item)] += 1;
  }
  return counts;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Filters history runs by service, status bucket, and free-text query (service, period, client, CUIT). */
export function filterGestionesHistory<T extends HistoryItemInput>({
  items,
  query,
  service,
  status,
}: {
  items: readonly T[];
  query: string;
  service: string;
  status: HistoryStatusFilter;
}): T[] {
  const q = normalize(query);
  const qDigits = digitsOnly(query);

  return items.filter((item) => {
    if (service !== "all" && item.operationId !== service) return false;
    if (status !== "all" && historyStatusOf(item) !== status) return false;
    if (!q) return true;

    const title = operationTitle(item.operationId, item.operationLabel);
    const [period, gets] = item.texts.search;
    const haystack = normalize(
      `${title} ${item.operationLabel} ${period} ${gets} ${item.searchText}`,
    );
    if (haystack.includes(q)) return true;
    return qDigits.length >= 3 && digitsOnly(item.searchText).includes(qDigits);
  });
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Parses ?servicio=<slug> from URL search params; defaults to "all". */
export function parseServiceFilter(
  raw: string | string[] | undefined,
  validOperationIds: readonly string[],
): string {
  const value = firstParam(raw);
  return value && validOperationIds.includes(value) ? value : "all";
}

/** Resolves legacy /gestiones/nueva redirects to /servicios or /servicios/<slug>. */
export function resolveNuevaGestionRedirect(
  rawOperation: string | string[] | undefined,
  validOperationIds: readonly string[],
): string {
  const value = firstParam(rawOperation);
  return value && validOperationIds.includes(value) ? `/servicios/${value}` : "/servicios";
}
