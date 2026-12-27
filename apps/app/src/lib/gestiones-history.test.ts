import { describe, expect, it } from "vitest";

import { makeRun } from "../test/history-run.ts";
import {
  countHistoryStatuses,
  filterGestionesHistory,
  historyStatusOf,
  parseServiceFilter,
  resolveNuevaGestionRedirect,
  type HistoryItemInput,
} from "./gestiones-history.ts";

describe("historyStatusOf", () => {
  it("separates queued runs from active running ones and groups partial with failed", () => {
    expect(historyStatusOf(makeRun({ state: "running", queued: true }))).toBe("queued");
    expect(historyStatusOf(makeRun({ state: "running", queued: false }))).toBe("running");
    expect(historyStatusOf(makeRun({ state: "completed" }))).toBe("completed");
    expect(historyStatusOf(makeRun({ state: "partial" }))).toBe("failed");
    expect(historyStatusOf(makeRun({ state: "failed" }))).toBe("failed");
  });
});

describe("filterGestionesHistory and counts", () => {
  const items: HistoryItemInput[] = [
    makeRun({ id: "r1", state: "running", queued: false }),
    makeRun({
      id: "r2",
      operationId: "constancia-inscripcion",
      operationLabel: "Descargar constancia de inscripción",
      texts: {
        gets: null,
        period: null,
        scope: "1 cliente · PDF oficial",
        search: ["", "PDF oficial"],
      },
      state: "running",
      queued: true,
      searchText: "Constructora Litoral S.A. 30709441238",
    }),
    makeRun({ id: "r3", state: "completed" }),
    makeRun({
      id: "r4",
      state: "partial",
      searchText: "Taller Belgrano S.R.L. 30698810027",
    }),
  ];

  it("counts every status bucket accurately", () => {
    expect(countHistoryStatuses(items)).toEqual({
      all: 4,
      running: 1,
      queued: 1,
      completed: 1,
      failed: 1,
    });
  });

  it("filters by service, status, and free-text query including client name and CUIT", () => {
    expect(
      filterGestionesHistory({
        items,
        query: "",
        service: "constancia-inscripcion",
        status: "all",
      }).map((x) => x.id),
    ).toEqual(["r2"]);

    expect(
      filterGestionesHistory({ items, query: "", service: "all", status: "failed" }).map(
        (x) => x.id,
      ),
    ).toEqual(["r4"]);

    expect(
      filterGestionesHistory({ items, query: "30-69881002-7", service: "all", status: "all" }).map(
        (x) => x.id,
      ),
    ).toEqual(["r4"]);

    expect(
      filterGestionesHistory({ items, query: "constancia", service: "all", status: "queued" }).map(
        (x) => x.id,
      ),
    ).toEqual(["r2"]);
  });
});

describe("parseServiceFilter and resolveNuevaGestionRedirect", () => {
  const valid = ["mis-comprobantes", "constancia-inscripcion"];

  it("accepts only known public operation ids for ?servicio=", () => {
    expect(parseServiceFilter("mis-comprobantes", valid)).toBe("mis-comprobantes");
    expect(parseServiceFilter(["constancia-inscripcion"], valid)).toBe("constancia-inscripcion");
    expect(parseServiceFilter("unknown-op", valid)).toBe("all");
    expect(parseServiceFilter(undefined, valid)).toBe("all");
  });

  it("redirects /gestiones/nueva to /servicios or /servicios/<slug> when valid", () => {
    expect(resolveNuevaGestionRedirect(undefined, valid)).toBe("/servicios");
    expect(resolveNuevaGestionRedirect("unknown", valid)).toBe("/servicios");
    expect(resolveNuevaGestionRedirect("mis-comprobantes", valid)).toBe(
      "/servicios/mis-comprobantes",
    );
    expect(resolveNuevaGestionRedirect(["constancia-inscripcion"], valid)).toBe(
      "/servicios/constancia-inscripcion",
    );
  });
});
