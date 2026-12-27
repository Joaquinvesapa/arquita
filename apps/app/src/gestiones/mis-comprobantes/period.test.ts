import { describe, expect, it } from "vitest";

import { periodIssues } from "./period.ts";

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
