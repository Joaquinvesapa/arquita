import type { HistoryItemInput } from "@/lib/gestiones-history";

/** An invented run of Mis Comprobantes in the history. */
export function makeRun(over: Partial<HistoryItemInput> = {}): HistoryItemInput {
  return {
    id: "r1",
    operationId: "mis-comprobantes",
    operationLabel: "Descargar Mis Comprobantes",
    dateFrom: "2026-11-01",
    dateTo: "2026-11-30",
    kinds: ["emitidos", "recibidos"],
    state: "completed",
    queued: false,
    clientsCount: 1,
    searchText: "Alimentos del Sur S.A. 30714829104 30-71482910-4",
    ...over,
  };
}
