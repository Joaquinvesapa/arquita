import { describe, expect, it } from "vitest";

import {
  hasMisComprobantes,
  otherPeople,
  relationsErrorMessage,
  relationsMeta,
  relationsPhases,
  relationsView,
  syncPhase,
  type ActiveSync,
} from "./relations-state.ts";

const base = {
  hasRelations: true,
  syncedAt: null,
  syncError: null,
  others: 0,
  credentialRejected: false,
  activeSync: null,
};
const synced = new Date("2026-12-03T13:42:00Z");
const queued: ActiveSync = { status: "QUEUED", step: null, attempts: 0, interrupted: false };
const running = (step: ActiveSync["step"]): ActiveSync => ({
  status: "RUNNING",
  step,
  attempts: 1,
  interrupted: false,
});

describe("relationsView", () => {
  it("is off without the check, whatever else is stored", () => {
    expect(relationsView({ ...base, hasRelations: false, syncedAt: synced, others: 2 })).toBe(
      "off",
    );
    expect(relationsView({ ...base, hasRelations: false, activeSync: queued })).toBe("off");
  });

  it("is never when nothing was read yet", () => {
    expect(relationsView(base)).toBe("never");
  });

  it("is syncing while a job is queued or running, even with a rejected clave", () => {
    expect(relationsView({ ...base, activeSync: queued })).toBe("syncing");
    expect(relationsView({ ...base, syncedAt: synced, activeSync: running("OPERATION") })).toBe(
      "syncing",
    );
    expect(relationsView({ ...base, credentialRejected: true, activeSync: queued })).toBe(
      "syncing",
    );
  });

  it("is bad when ARCA rejected the clave", () => {
    expect(relationsView({ ...base, credentialRejected: true })).toBe("bad");
    expect(
      relationsView({ ...base, credentialRejected: true, syncedAt: synced, syncError: "X" }),
    ).toBe("bad");
  });

  it("is failed when the last read failed, keeping the last good read", () => {
    expect(relationsView({ ...base, syncError: "ARCA_UNAVAILABLE" })).toBe("failed");
    expect(
      relationsView({ ...base, syncedAt: synced, others: 2, syncError: "UNEXPECTED_PAGE" }),
    ).toBe("failed");
  });

  it("is synced or empty after a good read", () => {
    expect(relationsView({ ...base, syncedAt: synced, others: 2 })).toBe("synced");
    expect(relationsView({ ...base, syncedAt: synced, others: 0 })).toBe("empty");
  });
});

describe("syncPhase and relationsPhases", () => {
  it("maps the job step to the artboard phases", () => {
    expect(syncPhase(queued)).toBe(1);
    expect(syncPhase(running("WAITING"))).toBe(1);
    expect(syncPhase(running(null))).toBe(1);
    expect(syncPhase(running("LOGIN"))).toBe(2);
    expect(syncPhase(running("OPERATION"))).toBe(3);
    expect(syncPhase(null)).toBe(1);
  });

  it("marks the running phase and the finished ones", () => {
    expect(relationsPhases("syncing", queued)).toEqual(["now", "todo", "todo", "todo"]);
    expect(relationsPhases("syncing", running("LOGIN"))).toEqual(["done", "now", "todo", "todo"]);
    expect(relationsPhases("syncing", running("OPERATION"))).toEqual([
      "done",
      "done",
      "now",
      "todo",
    ]);
  });

  it("marks the reading phase as failed after a failure", () => {
    expect(relationsPhases("failed", null)).toEqual(["done", "done", "bad", "todo"]);
  });

  it("has no progress to show in the other views", () => {
    expect(relationsPhases("synced", null)).toEqual(["todo", "todo", "todo", "todo"]);
  });
});

describe("relationsErrorMessage", () => {
  it.each([
    ["INVALID_CREDENTIALS", /rechaz/i],
    ["CAPTCHA_REQUIRED", /captcha/i],
    ["OTP_REQUIRED", /token/i],
    ["ACCOUNT_LOCKED", /bloque|manual/i],
    ["ARCA_UNAVAILABLE", /ARCA no respondió/],
    ["BROWSER_CRASHED", /Probá de nuevo/],
    ["UNEXPECTED_PAGE", /pantalla inesperada/],
    ["SERVICE_NOT_ENABLED", /habilitar .*Administrador de Relaciones de Clave Fiscal/],
    ["INTERNAL", /Probá de nuevo/],
    ["SOMETHING_NEW", /Probá de nuevo/],
  ])("maps %s to Spanish copy that keeps the last read", (code, pattern) => {
    const message = relationsErrorMessage(code);
    expect(message).toMatch(pattern);
    expect(message).not.toContain(code);
  });
});

describe("relationsErrorMessage SERVICE_NOT_ENABLED", () => {
  it("tells the accountant to enable the service in ARCA, with no retry suggestion", () => {
    const message = relationsErrorMessage("SERVICE_NOT_ENABLED");
    expect(message).toContain("Administrador de Relaciones de Clave Fiscal");
    expect(message).not.toMatch(/prob[aá]/i);
    expect(message).not.toMatch(/reintent/i);
  });
});

describe("otherPeople", () => {
  it("drops the client's own CUIT and sorts by name, nameless last", () => {
    const people = otherPeople("20245168734", [
      { cuit: "30715849302", name: "Zeta SA", services: [] },
      { cuit: "20245168734", name: "Titular", services: ["Mis Comprobantes"] },
      { cuit: "20076543215", name: null, services: [] },
      { cuit: "27111111112", name: "Alfa", services: [] },
    ]);
    expect(people.map((p) => p.cuit)).toEqual(["27111111112", "30715849302", "20076543215"]);
  });
});

describe("hasMisComprobantes", () => {
  it("matches the ARCA service name ignoring case and accents", () => {
    expect(hasMisComprobantes(["Portal IVA", "Mis Comprobantes"])).toBe(true);
    expect(hasMisComprobantes(["mis comprobantes"])).toBe(true);
    expect(hasMisComprobantes(["Mis Comprobantes Electrónicos"])).toBe(false);
    expect(hasMisComprobantes([])).toBe(false);
  });
});

describe("relationsMeta", () => {
  it("says when the relations were read, or that they were not", () => {
    expect(relationsMeta("synced", synced)).toMatch(/^Leídas de ARCA el 03\/12\/2026 · 10:42/);
    expect(relationsMeta("empty", synced)).toMatch(/^Leídas de ARCA el 03\/12\/2026 · 10:42/);
    expect(relationsMeta("never", null)).toBe("Todavía no se leyeron.");
    expect(relationsMeta("bad", null)).toBe("Todavía no se leyeron.");
    expect(relationsMeta("off", null)).toBe("");
    expect(relationsMeta("failed", synced)).toBe("Se conserva la última lectura correcta.");
    expect(relationsMeta("syncing", synced)).toBe(
      "Mostramos lo último que leímos hasta que termine.",
    );
  });
});
