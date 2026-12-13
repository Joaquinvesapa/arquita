import { describe, expect, it } from "vitest";

import {
  buenosAiresToday,
  misComprobantesParamsSchema,
  validateMisComprobantesPeriod,
} from "./params.ts";

const TODAY = "2026-12-03";

describe("validateMisComprobantesPeriod", () => {
  it("accepts a period ending yesterday", () => {
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2026-11-01", dateTo: "2026-12-02" }, TODAY),
    ).toEqual([]);
  });

  it("rejects an end date of today and later with the Spanish message", () => {
    for (const dateTo of ["2026-12-03", "2026-12-04"]) {
      expect(validateMisComprobantesPeriod({ dateFrom: "2026-11-01", dateTo }, TODAY)).toEqual([
        { field: "dateTo", message: "La fecha hasta tiene que ser como máximo ayer" },
      ]);
    }
  });

  it("rejects a start date after the end date", () => {
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2026-11-30", dateTo: "2026-11-01" }, TODAY),
    ).toEqual([
      { field: "dateFrom", message: "La fecha desde no puede ser posterior a la fecha hasta" },
    ]);
  });

  it("counts both ends: 365 days pass, 366 days do not", () => {
    // 2025-12-03 .. 2026-12-02 is 365 days inclusive.
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2025-12-03", dateTo: "2026-12-02" }, TODAY),
    ).toEqual([]);
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2025-12-02", dateTo: "2026-12-02" }, TODAY),
    ).toEqual([{ field: "dateFrom", message: "El período no puede superar los 365 días" }]);
  });

  it("handles a leap year: 366 inclusive days are too long", () => {
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2024-01-01", dateTo: "2024-12-30" }, "2025-01-01"),
    ).toEqual([]);
    expect(
      validateMisComprobantesPeriod({ dateFrom: "2023-12-31", dateTo: "2024-12-30" }, "2025-01-01"),
    ).toHaveLength(1);
  });
});

describe("buenosAiresToday", () => {
  it("uses the Buenos Aires calendar day, not UTC", () => {
    // 01:30 UTC on the 3rd is still the 2nd in Buenos Aires (UTC-3).
    expect(buenosAiresToday(new Date("2026-12-03T01:30:00Z"))).toBe("2026-12-02");
    expect(buenosAiresToday(new Date("2026-12-03T03:00:00Z"))).toBe("2026-12-03");
  });
});

describe("misComprobantesParamsSchema", () => {
  const valid = { kinds: ["emitidos", "recibidos"], dateFrom: "2020-01-01", dateTo: "2020-01-31" };

  it("accepts valid params", () => {
    expect(misComprobantesParamsSchema.parse(valid)).toEqual(valid);
  });

  it("rejects empty and duplicated kinds and unknown kinds", () => {
    expect(misComprobantesParamsSchema.safeParse({ ...valid, kinds: [] }).success).toBe(false);
    expect(
      misComprobantesParamsSchema.safeParse({ ...valid, kinds: ["emitidos", "emitidos"] }).success,
    ).toBe(false);
    expect(misComprobantesParamsSchema.safeParse({ ...valid, kinds: ["otros"] }).success).toBe(
      false,
    );
  });

  it("rejects malformed and impossible dates", () => {
    for (const dateFrom of ["2020-1-1", "01/01/2020", "2020-02-30", "x"]) {
      expect(misComprobantesParamsSchema.safeParse({ ...valid, dateFrom }).success).toBe(false);
    }
  });

  it("reports the period rules as Spanish issues on the right field", () => {
    const result = misComprobantesParamsSchema.safeParse({
      ...valid,
      dateFrom: "2020-02-01",
      dateTo: "2020-01-01",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ["dateFrom"],
      message: "La fecha desde no puede ser posterior a la fecha hasta",
    });
  });

  it("rejects a period ending today with the real clock", () => {
    const today = buenosAiresToday();
    const result = misComprobantesParamsSchema.safeParse({
      ...valid,
      dateFrom: today,
      dateTo: today,
    });
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "La fecha hasta tiene que ser como máximo ayer",
    );
  });
});
