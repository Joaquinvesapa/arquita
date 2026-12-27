import { validateMisComprobantesPeriod } from "@arquita/arca/operations/mis-comprobantes";
import { describe, expect, it } from "vitest";

import { inclusiveDays, periodPresets, yesterdayOf } from "./presets.ts";

function byId(today: string) {
  return Object.fromEntries(periodPresets(today).map((preset) => [preset.id, preset]));
}

describe("yesterdayOf", () => {
  it("steps back one calendar day, across months and years", () => {
    expect(yesterdayOf("2026-12-03")).toBe("2026-12-02");
    expect(yesterdayOf("2026-03-01")).toBe("2026-02-28");
    expect(yesterdayOf("2027-01-01")).toBe("2026-12-31");
  });
});

describe("periodPresets", () => {
  it("offers the artboard presets relative to today in Buenos Aires", () => {
    const presets = byId("2026-12-03");
    expect(presets.mes).toEqual({
      id: "mes",
      label: "Mes anterior",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(presets.tri).toMatchObject({
      label: "Últimos 3 meses",
      from: "2026-09-01",
      to: "2026-11-30",
    });
    expect(presets.anio).toMatchObject({
      label: "Año calendario 2025",
      from: "2025-01-01",
      to: "2025-12-31",
    });
    expect(presets["12m"]).toMatchObject({
      label: "Últimos 12 meses",
      from: "2025-12-03",
      to: "2026-12-02",
    });
  });

  it("rolls over the year in January", () => {
    const presets = byId("2027-01-15");
    expect(presets.mes).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(presets.tri).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(presets.anio).toMatchObject({ label: "Año calendario 2026" });
  });

  it("handles the first day of the month and leap years", () => {
    const presets = byId("2028-03-01");
    expect(presets.mes).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
    expect(presets["12m"]).toMatchObject({ to: "2028-02-29" });
  });

  it.each(["2026-12-03", "2027-01-01", "2027-03-01", "2028-03-01", "2028-12-31"])(
    "every preset passes the operation's period rules (%s)",
    (today) => {
      for (const preset of periodPresets(today)) {
        expect(
          validateMisComprobantesPeriod({ dateFrom: preset.from, dateTo: preset.to }, today),
        ).toEqual([]);
      }
    },
  );
});

describe("inclusiveDays", () => {
  it("counts both ends of the period", () => {
    expect(inclusiveDays("2026-11-01", "2026-11-30")).toBe(30);
    expect(inclusiveDays("2025-12-03", "2026-12-02")).toBe(365);
    expect(inclusiveDays("2026-11-30", "2026-11-01")).toBe(-28);
    expect(inclusiveDays("", "2026-11-01")).toBeNull();
    expect(inclusiveDays("2026-13-45", "2026-11-01")).toBeNull();
  });
});
