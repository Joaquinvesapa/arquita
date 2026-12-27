import { describe, expect, it } from "vitest";

import { ccmaPeriodCheck } from "./period.ts";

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
