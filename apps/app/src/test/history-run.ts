import type { HistoryItemInput } from "@/lib/gestiones-history";

/** An invented run of Mis Comprobantes in the history. */
export function makeRun(over: Partial<HistoryItemInput> = {}): HistoryItemInput {
  return {
    id: "r1",
    operationId: "mis-comprobantes",
    operationLabel: "Descargar Mis Comprobantes",
    state: "completed",
    queued: false,
    searchText: "Alimentos del Sur S.A. 30714829104 30-71482910-4",
    texts: {
      gets: "Emitidos y recibidos",
      period: "01/11/2026 – 30/11/2026",
      scope: "01/11/2026 – 30/11/2026 · Emitidos y recibidos",
      search: ["01/11/2026 30/11/2026", "Emitidos y recibidos"],
    },
    ...over,
  };
}
