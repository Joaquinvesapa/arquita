import { describe, expect, it, vi } from "vitest";

import { historyDetail } from "@/lib/gestiones-history";

vi.mock("server-only", () => ({}));

import { misComprobantesServer } from "./server.ts";

const { describeRun, holdsService } = misComprobantesServer;
const period = { dateFrom: "2026-11-01", dateTo: "2026-11-30" };

describe("Mis Comprobantes on the server", () => {
  it("uses the represented persons holding Mis Comprobantes, whatever the case and spacing", () => {
    expect(holdsService(["Libro de IVA Digital", " mis  comprobantes "])).toBe(true);
    expect(holdsService(["Mis Comprobantes 2", "Sistema registral", "CCMA"])).toBe(false);
    expect(holdsService([])).toBe(false);
  });

  it("describes a run by its kinds and its period", () => {
    const texts = describeRun({ ...period, kinds: ["emitidos"] }, 1);
    expect(texts).toEqual({
      gets: "Emitidos",
      period: "01/11/2026 – 30/11/2026",
      scope: "01/11/2026 – 30/11/2026 · Emitidos",
      search: ["01/11/2026 30/11/2026", "Emitidos"],
    });
    expect(historyDetail({ texts }, 1)).toBe("Emitidos · 1 cliente");
  });

  it("does not break with params it cannot read", () => {
    const nothing = { gets: "", period: null, scope: "", search: ["", ""] };
    for (const stored of [null, {}, "x", { ...period, kinds: ["ambos"] }]) {
      expect(describeRun(stored, 1)).toEqual(nothing);
    }
  });
});
