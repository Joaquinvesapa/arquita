import { describe, expect, it } from "vitest";

import {
  constanciaMismatch,
  constanciaNote,
  constanciaStatus,
  worstConstancia,
} from "./vigencia.ts";

describe("constanciaStatus", () => {
  const TODAY = "2026-12-04";

  it("is never when there is no constancia or no vigencia", () => {
    expect(constanciaStatus(null, TODAY)).toEqual({
      status: "never",
      validUntil: null,
      daysLeft: null,
    });
  });

  it("is vencida the day after validUntil and vigente through the same day", () => {
    expect(constanciaStatus("2026-12-03", TODAY)).toMatchObject({
      status: "expired",
      daysLeft: -1,
    });
    expect(constanciaStatus("2026-12-04", TODAY)).toMatchObject({ status: "soon", daysLeft: 0 });
  });

  it("is vence pronto at 7 days or fewer and vigente from 8 days", () => {
    expect(constanciaStatus("2026-12-11", TODAY)).toEqual({
      status: "soon",
      validUntil: "2026-12-11",
      daysLeft: 7,
    });
    expect(constanciaStatus("2026-12-12", TODAY)).toEqual({
      status: "ok",
      validUntil: "2026-12-12",
      daysLeft: 8,
    });
  });
});

describe("constanciaMismatch", () => {
  it("warns when ARCA shows a monotributista the client is not marked as", () => {
    expect(constanciaMismatch({ own: true, marked: false, arca: true })).toBe("unmarked");
  });

  it("warns when the client is marked but ARCA does not show a monotributista", () => {
    expect(constanciaMismatch({ own: true, marked: true, arca: false })).toBe("marked");
  });

  it("is silent when they agree, and for represented persons (they have no marking)", () => {
    expect(constanciaMismatch({ own: true, marked: true, arca: true })).toBeNull();
    expect(constanciaMismatch({ own: true, marked: false, arca: false })).toBeNull();
    expect(constanciaMismatch({ own: false, marked: false, arca: true })).toBeNull();
    expect(constanciaMismatch({ own: false, marked: true, arca: false })).toBeNull();
  });
});

describe("launcher helpers for the constancia", () => {
  const c = (
    status: "never" | "expired" | "soon" | "ok",
    validUntil: string | null,
    daysLeft: number | null,
  ) => ({
    status,
    validUntil,
    daysLeft,
  });

  it("takes the worst status of a client's persons (never > vencida > vence pronto > vigente)", () => {
    const ok = c("ok", "2027-01-31", 58);
    const soon = c("soon", "2026-12-08", 4);
    const expired = c("expired", "2026-11-30", -4);
    const never = c("never", null, null);
    expect(worstConstancia([ok, soon, expired, never])).toBe(never);
    expect(worstConstancia([ok, soon, expired])).toBe(expired);
    expect(worstConstancia([ok, soon])).toBe(soon);
    expect(worstConstancia([ok])).toBe(ok);
    expect(worstConstancia([])).toBeNull();
  });

  it("writes the detail line under each status", () => {
    expect(constanciaNote(c("never", null, null))).toBe("");
    expect(constanciaNote(c("expired", "2026-11-30", -4))).toBe("Venció el 30/11/2026");
    expect(constanciaNote(c("soon", "2026-12-04", 0))).toBe("Vigente hasta el 04/12/2026 (hoy)");
    expect(constanciaNote(c("soon", "2026-12-05", 1))).toBe("Vigente hasta el 05/12/2026 (1 día)");
    expect(constanciaNote(c("soon", "2026-12-08", 4))).toBe("Vigente hasta el 08/12/2026 (4 días)");
    expect(constanciaNote(c("ok", "2027-01-31", 58))).toBe("Hasta el 31/01/2027");
  });
});
