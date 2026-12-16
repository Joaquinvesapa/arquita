import { describe, expect, it } from "vitest";

import { attentionItems, lastRunText } from "./dashboard-view.ts";

// 2026-12-16 15:00 in Buenos Aires (UTC-3).
const now = new Date("2026-12-16T18:00:00Z");

describe("lastRunText", () => {
  it("is null when the service never ran", () => {
    expect(lastRunText(null, now)).toBeNull();
  });

  it("says hoy for a run earlier the same Buenos Aires day", () => {
    expect(lastRunText(new Date("2026-12-16T03:30:00Z"), now)).toBe("hoy");
  });

  it("uses the Buenos Aires day, not UTC: 23:30 of the 15th is ayer", () => {
    // 2026-12-16T02:30Z is 2026-12-15 23:30 in Buenos Aires.
    expect(lastRunText(new Date("2026-12-16T02:30:00Z"), now)).toBe("ayer");
  });

  it("shows day and month for older runs of the same year", () => {
    expect(lastRunText(new Date("2026-12-12T15:00:00Z"), now)).toBe("12 dic");
  });

  it("adds the year for runs of another year", () => {
    expect(lastRunText(new Date("2025-11-03T15:00:00Z"), now)).toBe("3 nov 2025");
  });
});

describe("attentionItems", () => {
  const none = { count: 0, onlyId: null };

  it("is empty when nothing needs review", () => {
    expect(attentionItems({ rejectedKeys: none, untestedKeys: none, failedRuns: none })).toEqual(
      [],
    );
  });

  it("links one item straight to its detail and several to the list", () => {
    expect(
      attentionItems({
        rejectedKeys: { count: 3, onlyId: "c1" },
        untestedKeys: { count: 1, onlyId: "c2" },
        failedRuns: { count: 1, onlyId: "r1" },
      }),
    ).toEqual([
      { id: "rejected", label: "Claves rechazadas", count: 3, href: "/clientes", tone: "failed" },
      {
        id: "failed",
        label: "Gestiones con fallas",
        count: 1,
        href: "/gestiones/r1",
        tone: "failed",
      },
      {
        id: "untested",
        label: "Claves sin probar",
        count: 1,
        href: "/clientes/c2",
        tone: "running",
      },
    ]);
  });

  it("drops the items whose count is zero", () => {
    expect(
      attentionItems({
        rejectedKeys: none,
        untestedKeys: none,
        failedRuns: { count: 2, onlyId: "r9" },
      }),
    ).toEqual([
      { id: "failed", label: "Gestiones con fallas", count: 2, href: "/gestiones", tone: "failed" },
    ]);
  });
});
