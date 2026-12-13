import { describe, expect, it } from "vitest";

import {
  formatDate,
  formatDateTime,
  IVA_CONDITION_LABELS,
  ivaLabel,
  keyStateDescription,
  keyStateTitle,
} from "./client-labels.ts";

describe("IVA labels", () => {
  it("labels both conditions", () => {
    expect(IVA_CONDITION_LABELS).toEqual({
      MONOTRIBUTISTA: "Monotributista",
      RESPONSABLE_INSCRIPTO: "Responsable inscripto",
    });
    expect(ivaLabel("RESPONSABLE_INSCRIPTO")).toBe("Responsable inscripto");
  });

  it("labels a missing condition as «No aplica»", () => {
    expect(ivaLabel(null)).toBe("No aplica");
  });
});

describe("dates (es-AR, Buenos Aires)", () => {
  it("formats dd/mm/aaaa in Buenos Aires time", () => {
    // 02:30 UTC is still the previous day in UTC-3.
    expect(formatDate(new Date("2026-11-04T02:30:00Z"))).toBe("03/11/2026");
  });

  it("formats date and 24h time", () => {
    expect(formatDateTime(new Date("2026-11-28T12:47:00Z"))).toBe("28/11/2026 09:47");
  });
});

describe("key state texts", () => {
  const at = new Date("2026-11-28T12:47:00Z");

  it("titles per state", () => {
    expect(keyStateTitle("untested", null)).toBe("Sin probar todavía");
    expect(keyStateTitle("saved", at)).toBe("Confirmada · ARCA la aceptó el 28/11/2026 09:47");
    expect(keyStateTitle("saved", null)).toBe("Confirmada");
    expect(keyStateTitle("rejected", at)).toBe("Rechazada por ARCA el 28/11/2026 09:47");
    expect(keyStateTitle("rejected", null)).toBe("Rechazada por ARCA");
  });

  it("descriptions per state", () => {
    expect(keyStateDescription("untested")).toBe(
      "Probala ahora o se confirma sola en la primera gestión de este cliente.",
    );
    expect(keyStateDescription("saved")).toBe("Se usa solo para entrar a ARCA en tus gestiones.");
    expect(keyStateDescription("rejected")).toBe(
      "ARCA dice que el CUIT o la clave no son correctos. Cargá la clave nueva.",
    );
  });
});
