import { describe, expect, it } from "vitest";

import {
  CCMA_STATE_LABELS,
  ccmaCalculationText,
  ccmaCountsText,
  ccmaJobState,
  ccmaMonthsText,
  ccmaOutputsLabel,
  ccmaPeriodText,
  countCcmaStates,
  NO_CCMA_NOTE,
} from "./run.ts";

describe("ccma (design/ccma/04-gestion-ccma.html)", () => {
  it("shows a job failed with NO_CCMA as «Sin CCMA», never as a failure", () => {
    expect(ccmaJobState({ phase: "fail", errorCode: "NO_CCMA" })).toBe("no-ccma");
    expect(ccmaJobState({ phase: "fail", errorCode: "ARCA_UNAVAILABLE" })).toBe("fail");
    expect(ccmaJobState({ phase: "fail", errorCode: null })).toBe("fail");
    expect(ccmaJobState({ phase: "done", errorCode: null })).toBe("done");
    expect(ccmaJobState({ phase: "down", errorCode: null })).toBe("down");
    expect(CCMA_STATE_LABELS).toEqual({
      done: "Completado",
      fail: "Fallido",
      "no-ccma": "Sin CCMA",
    });
    expect(NO_CCMA_NOTE).toBe(
      "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo en el período elegido. No hay archivos que bajar.",
    );
  });

  it("counts the summary's states and words them like the artboard", () => {
    const counts = countCcmaStates([
      { phase: "done", errorCode: null },
      { phase: "done", errorCode: null },
      { phase: "done", errorCode: null },
      { phase: "fail", errorCode: "ARCA_UNAVAILABLE" },
      { phase: "fail", errorCode: "NO_CCMA" },
    ]);
    expect(counts).toEqual({ all: 5, done: 3, fail: 1, "no-ccma": 1, active: 0 });
    expect(ccmaCountsText(counts)).toBe("3 completados · 1 fallido · 1 sin CCMA");
    expect(ccmaCountsText({ all: 3, done: 1, fail: 2, "no-ccma": 0, active: 0 })).toBe(
      "1 completado · 2 fallidos",
    );
    expect(ccmaCountsText({ all: 2, done: 0, fail: 0, "no-ccma": 0, active: 2 })).toBe(
      "2 en curso",
    );
  });

  it("names the outputs «Excel», «PDF de ARCA» or both", () => {
    expect(ccmaOutputsLabel(["xlsx", "pdf"])).toBe("Excel + PDF de ARCA");
    expect(ccmaOutputsLabel(["pdf", "xlsx"])).toBe("Excel + PDF de ARCA");
    expect(ccmaOutputsLabel(["xlsx"])).toBe("Excel");
    expect(ccmaOutputsLabel(["pdf"])).toBe("PDF de ARCA");
    expect(ccmaOutputsLabel([])).toBe("Sin salida");
  });

  it("writes the period as MM/AAAA a MM/AAAA and counts its months", () => {
    expect(ccmaPeriodText("2026-01", "2026-12")).toBe("01/2026 a 12/2026");
    expect(ccmaMonthsText(12)).toBe("12 meses");
    expect(ccmaMonthsText(1)).toBe("1 mes");
  });

  it("shows one fecha de cálculo, or the range when the jobs ran on different days", () => {
    expect(ccmaCalculationText(["2026-12-12", "2026-12-12"])).toBe("12/12/2026");
    expect(ccmaCalculationText(["2026-12-13", "2026-12-12"])).toBe("12/12/2026 a 13/12/2026");
    expect(ccmaCalculationText([])).toBeNull();
  });
});
