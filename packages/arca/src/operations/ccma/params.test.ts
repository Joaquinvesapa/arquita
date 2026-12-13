import { describe, expect, it } from "vitest";

import { buenosAiresToday } from "../mis-comprobantes/params.ts";
import {
  CCMA_MAX_MONTHS,
  CCMA_MESSAGES,
  ccmaParamsSchema,
  ccmaPeriodPresets,
  validateCcmaPeriod,
} from "./params.ts";

const TODAY = "2026-12-12";
const check = (periodFrom: string, periodTo: string) =>
  validateCcmaPeriod({ periodFrom, periodTo }, TODAY);

describe("validateCcmaPeriod", () => {
  it("accepts exactly 48 months and rejects 49 with the artboard message", () => {
    expect(CCMA_MAX_MONTHS).toBe(48);
    expect(check("2023-01", "2026-12")).toEqual([]);
    expect(check("2022-12", "2026-12")).toEqual([
      {
        field: "periodFrom",
        message:
          "El período puede abarcar hasta 48 meses y elegiste 49. Acortalo o hacé otra gestión para el resto.",
      },
    ]);
  });

  it("accepts 04/2000 and rejects 03/2000", () => {
    expect(check("2000-04", "2000-04")).toEqual([]);
    expect(check("2000-03", "2000-04")).toEqual([
      { field: "periodFrom", message: "El período desde no puede ser anterior a 04/2000." },
    ]);
  });

  it("accepts the current month and rejects the next one", () => {
    expect(check("2026-12", "2026-12")).toEqual([]);
    expect(check("2026-12", "2027-01")).toEqual([
      { field: "periodTo", message: "El período hasta no puede ser posterior a 12/2026." },
    ]);
  });

  it("rejects a hasta before the desde and accepts a one-month period", () => {
    expect(check("2026-05", "2026-04")).toEqual([
      {
        field: "periodTo",
        message: "El período hasta tiene que ser igual o posterior al desde.",
      },
    ]);
    expect(check("2026-05", "2026-05")).toEqual([]);
  });
});

describe("ccmaParamsSchema", () => {
  const valid = { periodFrom: "2024-01", periodTo: "2024-12", outputs: ["xlsx"] };

  it("accepts valid params and each output combination", () => {
    for (const outputs of [["xlsx"], ["pdf"], ["xlsx", "pdf"]]) {
      expect(ccmaParamsSchema.safeParse({ ...valid, outputs }).success).toBe(true);
    }
  });

  it("rejects empty outputs with the artboard message", () => {
    const result = ccmaParamsSchema.safeParse({ ...valid, outputs: [] });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Elegí al menos una: Excel, PDF de ARCA o los dos.",
    ]);
    expect(CCMA_MESSAGES.noOutputs).toBe("Elegí al menos una: Excel, PDF de ARCA o los dos.");
  });

  it("rejects duplicate outputs and unknown keys or formats", () => {
    expect(ccmaParamsSchema.safeParse({ ...valid, outputs: ["xlsx", "xlsx"] }).success).toBe(false);
    expect(ccmaParamsSchema.safeParse({ ...valid, outputs: ["csv"] }).success).toBe(false);
    expect(ccmaParamsSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(ccmaParamsSchema.safeParse({ ...valid, periodFrom: "2024-13" }).success).toBe(false);
    expect(ccmaParamsSchema.safeParse({ ...valid, periodFrom: "01/2024" }).success).toBe(false);
  });

  it("applies the period rules with the Buenos Aires clock", () => {
    const month = buenosAiresToday().slice(0, 7);
    expect(
      ccmaParamsSchema.safeParse({ ...valid, periodFrom: month, periodTo: month }).success,
    ).toBe(true);
    const [year, m] = month.split("-").map(Number) as [number, number];
    const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
    const result = ccmaParamsSchema.safeParse({ ...valid, periodFrom: month, periodTo: next });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["periodTo"]);
  });
});

describe("ccmaPeriodPresets", () => {
  it("offers the artboard quick choices relative to the current month", () => {
    expect(ccmaPeriodPresets(TODAY)).toEqual([
      { id: "12", label: "Últimos 12 meses", periodFrom: "2026-01", periodTo: "2026-12" },
      { id: "year", label: "Este año", periodFrom: "2026-01", periodTo: "2026-12" },
      { id: "prev", label: "Año anterior", periodFrom: "2025-01", periodTo: "2025-12" },
      { id: "48", label: "Últimos 48 meses", periodFrom: "2023-01", periodTo: "2026-12" },
    ]);
    for (const preset of ccmaPeriodPresets("2026-03-01")) {
      expect(validateCcmaPeriod(preset, "2026-03-01")).toEqual([]);
    }
  });
});
