import { describe, expect, it } from "vitest";

import { ccmaPeriodCheck, periodIssues } from "./gestion-period.ts";

describe("periodIssues", () => {
  const today = "2026-12-03";

  it("accepts a valid period", () => {
    expect(periodIssues("2026-11-01", "2026-11-30", today)).toEqual([]);
    expect(periodIssues("2025-12-03", "2026-12-02", today)).toEqual([]);
  });

  it("asks for both dates", () => {
    expect(periodIssues("", "2026-11-30", today)).toEqual(["Completá las dos fechas."]);
    expect(periodIssues("2026-11-01", "", today)).toEqual(["Completá las dos fechas."]);
  });

  it("reuses the operation's messages", () => {
    expect(periodIssues("2026-11-30", "2026-11-01", today)).toEqual([
      "La fecha desde no puede ser posterior a la fecha hasta",
    ]);
    expect(periodIssues("2025-12-02", "2026-12-02", today)).toEqual([
      "El período no puede superar los 365 días",
    ]);
    expect(periodIssues("2026-11-20", "2026-12-03", today)).toEqual([
      "La fecha hasta tiene que ser como máximo ayer",
    ]);
  });
});

describe("ccmaPeriodCheck (design/ccma/01-configuracion-arriba.html)", () => {
  const today = "2026-12-12";

  it("accepts up to 48 months and counts them", () => {
    expect(ccmaPeriodCheck({ periodFrom: "2026-01", periodTo: "2026-12" }, today)).toEqual({
      issues: [],
      months: 12,
    });
    expect(ccmaPeriodCheck({ periodFrom: "2023-01", periodTo: "2026-12" }, today)).toEqual({
      issues: [],
      months: 48,
    });
  });

  it("reuses the operation's messages, with the field they belong to", () => {
    expect(ccmaPeriodCheck({ periodFrom: "2022-12", periodTo: "2026-12" }, today)).toEqual({
      issues: [
        {
          field: "periodFrom",
          message:
            "El período puede abarcar hasta 48 meses y elegiste 49. Acortalo o hacé otra gestión para el resto.",
        },
      ],
      months: 49,
    });
    expect(ccmaPeriodCheck({ periodFrom: "2000-03", periodTo: "2000-12" }, today).issues).toEqual([
      { field: "periodFrom", message: "El período desde no puede ser anterior a 04/2000." },
    ]);
    expect(ccmaPeriodCheck({ periodFrom: "2026-05", periodTo: "2026-04" }, today).issues).toEqual([
      { field: "periodTo", message: "El período hasta tiene que ser igual o posterior al desde." },
    ]);
    expect(ccmaPeriodCheck({ periodFrom: "2026-05", periodTo: "2027-01" }, today).issues).toEqual([
      { field: "periodTo", message: "El período hasta no puede ser posterior a 12/2026." },
    ]);
  });

  it("rejects a malformed month instead of passing it as valid", () => {
    expect(ccmaPeriodCheck({ periodFrom: "2026-13", periodTo: "2026-12" }, today)).toEqual({
      issues: [{ field: "periodFrom", message: "Período inválido (AAAA-MM)" }],
      months: 0,
    });
  });
});
