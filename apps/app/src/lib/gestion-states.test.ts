import { describe, expect, it } from "vitest";

import {
  CCMA_OPERATION_ID,
  CCMA_STATE_LABELS,
  ccmaCalculationText,
  ccmaCountsText,
  ccmaJobState,
  ccmaMonthsText,
  ccmaOutputsLabel,
  ccmaPeriodText,
  countCcmaStates,
  holdsCcma,
  NO_CCMA_NOTE,
  constanciaMismatch,
  constanciaNote,
  DATOS_REGISTRALES_OPERATION_ID,
  estimateDatosRegistralesSeconds,
  isRegistralOperation,
  estimateConstanciaSeconds,
  operationTitle,
  phaseLabel,
  worstConstancia,
  constanciaStatus,
  countByPhase,
  ENQUEUE_FAILED_MESSAGE,
  failureAdvice,
  isRetryableFailure,
  isoToDisplay,
  jobMessage,
  jobPhase,
  kindsLabel,
  overallState,
  PHASE_LABELS,
  runProgress,
} from "./gestion-states.ts";

const job = (over: Partial<Parameters<typeof jobPhase>[0]> = {}) => ({
  status: "QUEUED" as const,
  step: null,
  attempts: 0,
  error: null,
  ...over,
});

describe("jobPhase", () => {
  it("maps the worker's status and step to the artboard's phases", () => {
    expect(jobPhase(job())).toBe("queue");
    expect(jobPhase(job({ status: "RUNNING", step: "WAITING" }))).toBe("turn");
    expect(jobPhase(job({ status: "RUNNING", step: null }))).toBe("turn");
    expect(jobPhase(job({ status: "RUNNING", step: "LOGIN" }))).toBe("login");
    expect(jobPhase(job({ status: "RUNNING", step: "OPERATION" }))).toBe("down");
    expect(jobPhase(job({ status: "SUCCEEDED" }))).toBe("done");
    expect(jobPhase(job({ status: "FAILED", error: "x" }))).toBe("fail");
    expect(jobPhase(job({ status: "CANCELLED" }))).toBe("fail");
  });

  it("shows a job queued for another attempt as waiting for its turn", () => {
    expect(
      jobPhase(job({ attempts: 1, error: "ARCA no está respondiendo, se va a reintentar" })),
    ).toBe("turn");
  });

  it("labels the phases in Spanish", () => {
    expect(PHASE_LABELS).toEqual({
      queue: "En cola",
      turn: "Esperando turno",
      login: "Ingresando a ARCA",
      down: "Descargando",
      done: "Listo",
      fail: "Falló",
    });
  });
});

describe("runProgress and overallState", () => {
  it("counts done jobs and picks the overall state", () => {
    const running = ["done", "down", "queue"] as const;
    expect(runProgress([...running])).toEqual({ total: 3, done: 1, failed: 0, active: 2 });
    expect(overallState([...running])).toBe("running");
    expect(overallState(["done", "done"])).toBe("completed");
    expect(overallState(["done", "fail"])).toBe("partial");
    expect(overallState(["fail", "fail"])).toBe("failed");
    expect(overallState(["fail", "queue"])).toBe("running");
    expect(overallState([])).toBe("running");
  });

  it("counts jobs per phase for the filters", () => {
    expect(countByPhase(["done", "done", "fail", "turn"])).toEqual({
      all: 4,
      queue: 0,
      turn: 1,
      login: 0,
      down: 0,
      done: 2,
      fail: 1,
    });
  });
});

describe("failures", () => {
  it("only retries what an ARCA outage or a browser crash broke", () => {
    expect(isRetryableFailure("ARCA no está respondiendo, se va a reintentar")).toBe(true);
    expect(isRetryableFailure("El navegador se cerró inesperadamente")).toBe(true);
    expect(isRetryableFailure(ENQUEUE_FAILED_MESSAGE)).toBe(true);
    expect(isRetryableFailure("ARCA rechazó el CUIT o la clave fiscal")).toBe(false);
    expect(isRetryableFailure("ARCA no lista a esta persona para Mis Comprobantes")).toBe(false);
    expect(isRetryableFailure("ARCA está operando sobre otra persona: no se descargó nada")).toBe(
      false,
    );
    expect(isRetryableFailure(null)).toBe(false);
  });

  it("decides by error code, never by the message", () => {
    for (const code of ["ARCA_UNAVAILABLE", "BROWSER_CRASHED", "INTERRUPTED", "ENQUEUE_FAILED"]) {
      expect(isRetryableFailure("ARCA no pudo entregar el archivo, se va a reintentar", code)).toBe(
        true,
      );
      expect(isRetryableFailure(null, code)).toBe(true);
    }
    for (const code of [
      "INVALID_CREDENTIALS",
      "WRONG_PERSON",
      "PERSON_NOT_AVAILABLE",
      "SERVICE_NOT_ENABLED",
      "EXPORT_FORMAT_CHANGED",
      "INTERNAL",
      "STALE",
    ]) {
      // Even when the text looks retryable, the code wins.
      expect(isRetryableFailure("ARCA no está respondiendo, se va a reintentar", code)).toBe(false);
    }
  });

  it("points to the page that fixes the failure", () => {
    expect(failureAdvice("ARCA rechazó el CUIT o la clave fiscal")).toBe("clave");
    expect(failureAdvice("ARCA no lista a esta persona para Mis Comprobantes")).toBe("relations");
    expect(failureAdvice("ARCA no está respondiendo, se va a reintentar")).toBeNull();
    expect(failureAdvice(null)).toBeNull();
  });
});

describe("kindsLabel", () => {
  it("names the chosen kinds", () => {
    expect(kindsLabel(["emitidos"])).toBe("Emitidos");
    expect(kindsLabel(["recibidos"])).toBe("Recibidos");
    expect(kindsLabel(["emitidos", "recibidos"])).toBe("Emitidos y recibidos");
  });
});

describe("jobMessage", () => {
  it("says what each phase is doing", () => {
    expect(jobMessage("queue", false, null)).toBe(
      "En cola. Entra a ARCA cuando le toque su turno.",
    );
    expect(jobMessage("turn", false, null)).toBe(
      "Esperando su turno: hacemos una pausa antes de entrar a ARCA.",
    );
    expect(jobMessage("turn", true, null)).toBe(
      "ARCA no respondió: se reintenta solo en unos minutos.",
    );
    expect(jobMessage("login", false, null)).toBe("Entrando a ARCA con la clave guardada.");
    expect(jobMessage("down", false, null)).toBe("Descargando los comprobantes del período.");
    expect(jobMessage("done", false, null)).toBeNull();
    expect(jobMessage("fail", false, "Motivo")).toBe("Motivo");
  });
});

describe("isoToDisplay", () => {
  it("formats YYYY-MM-DD as dd/mm/aaaa", () => {
    expect(isoToDisplay("2026-11-01")).toBe("01/11/2026");
    expect(isoToDisplay("")).toBe("—");
  });
});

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

describe("failureAdvice for the constancia", () => {
  it("sends a person without the Sistema registral service to the relations, by code", () => {
    expect(
      failureAdvice(
        "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
        "SERVICE_NOT_ENABLED",
      ),
    ).toBe("relations");
    expect(isRetryableFailure("x", "SERVICE_NOT_ENABLED")).toBe(false);
  });

  it("keeps the message rules when no code decides", () => {
    expect(failureAdvice("ARCA rechazó el CUIT o la clave fiscal", "INVALID_CREDENTIALS")).toBe(
      "clave",
    );
    expect(failureAdvice("ARCA no está respondiendo", "ARCA_UNAVAILABLE")).toBeNull();
  });
});

describe("jobMessage for the constancia", () => {
  it("describes the printing step instead of the download", () => {
    expect(jobMessage("down", false, null, "constancia-inscripcion")).toBe(
      "Imprimiendo la constancia de ARCA. Si es monotributista, sigue con la de Opción.",
    );
    expect(jobMessage("down", false, null)).toBe("Descargando los comprobantes del período.");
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

  it("estimates the constancia run from clients and persons", () => {
    expect(estimateConstanciaSeconds({ clients: 0, persons: 0 })).toBeNull();
    expect(estimateConstanciaSeconds({ clients: 1, persons: 1 })).toEqual({ low: 20, high: 120 });
    expect(estimateConstanciaSeconds({ clients: 3, persons: 4 })).toEqual({
      low: 2 * 45 + 4 * 20,
      high: 2 * 120 + 4 * 120,
    });
  });

  it("titles the constancia operation as the artboard does and leaves the others alone", () => {
    expect(operationTitle("constancia-inscripcion", "Descargar constancia de inscripción")).toBe(
      "Constancia de inscripción",
    );
    expect(operationTitle("mis-comprobantes", "Descargar Mis Comprobantes")).toBe(
      "Descargar Mis Comprobantes",
    );
  });
});

describe("phaseLabel", () => {
  it("says Generando PDF for the constancia's working phase and keeps every other label", () => {
    expect(phaseLabel("down", "constancia-inscripcion")).toBe("Generando PDF");
    expect(phaseLabel("down", "mis-comprobantes")).toBe(PHASE_LABELS.down);
    expect(phaseLabel("down")).toBe("Descargando");
    expect(phaseLabel("done", "constancia-inscripcion")).toBe("Listo");
  });
});

describe("datos registrales (design/datos-registrales)", () => {
  it("has its operation id and counts as a Sistema registral operation, like the constancia", () => {
    expect(DATOS_REGISTRALES_OPERATION_ID).toBe("datos-registrales");
    expect(isRegistralOperation("datos-registrales")).toBe(true);
    expect(isRegistralOperation("constancia-inscripcion")).toBe(true);
    expect(isRegistralOperation("mis-comprobantes")).toBe(false);
  });

  it("titles the operation «Datos registrales»", () => {
    expect(operationTitle("datos-registrales", "Descargar datos registrales")).toBe(
      "Datos registrales",
    );
  });

  it("says Generando PDF while ARCA builds the report and keeps every other label", () => {
    expect(phaseLabel("down", "datos-registrales")).toBe("Generando PDF");
    expect(phaseLabel("done", "datos-registrales")).toBe("Listo");
    expect(phaseLabel("login", "datos-registrales")).toBe("Ingresando a ARCA");
  });

  it("describes the working step as waiting for ARCA's report", () => {
    expect(jobMessage("down", false, null, "datos-registrales")).toBe(
      "Esperando el reporte de ARCA…",
    );
    expect(jobMessage("fail", false, "ARCA no generó el reporte", "datos-registrales")).toBe(
      "ARCA no generó el reporte",
    );
  });

  it("estimates one PDF per person: 45-120 s between clients plus 20-60 s per person", () => {
    expect(estimateDatosRegistralesSeconds({ clients: 0, persons: 0 })).toBeNull();
    expect(estimateDatosRegistralesSeconds({ clients: 1, persons: 1 })).toEqual({
      low: 20,
      high: 60,
    });
    expect(estimateDatosRegistralesSeconds({ clients: 3, persons: 5 })).toEqual({
      low: 2 * 45 + 5 * 20,
      high: 2 * 120 + 5 * 60,
    });
  });

  it("sends SERVICE_NOT_ENABLED to the relations and gives no advice for WRONG_PERSON", () => {
    expect(failureAdvice("x", "SERVICE_NOT_ENABLED")).toBe("relations");
    expect(failureAdvice("x", "WRONG_PERSON")).toBeNull();
    expect(isRetryableFailure("x", "WRONG_PERSON")).toBe(false);
  });
});

describe("ccma (design/ccma/04-gestion-ccma.html)", () => {
  it("has its operation id and is titled «CCMA»", () => {
    expect(CCMA_OPERATION_ID).toBe("ccma");
    expect(operationTitle("ccma", "CCMA: cuenta corriente de monotributistas y autónomos")).toBe(
      "CCMA",
    );
    expect(isRegistralOperation("ccma")).toBe(false);
  });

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

  it("never retries a NO_CCMA job nor sends it to the clave or the relations", () => {
    expect(isRetryableFailure("x", "NO_CCMA")).toBe(false);
    expect(failureAdvice("x", "NO_CCMA")).toBeNull();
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

  it("offers a represented person only when ARCA lists the CCMA service for it", () => {
    expect(
      holdsCcma(["CCMA - CUENTA CORRIENTE DE CONTRIBUYENTES MONOTRIBUTISTAS Y AUTONOMOS"]),
    ).toBe(true);
    expect(holdsCcma(["  ccma "])).toBe(true);
    expect(holdsCcma(["Mis Comprobantes", "Sistema registral"])).toBe(false);
    expect(holdsCcma(["CCMAX"])).toBe(false);
  });

  it("says the job calculates the debt while it works in ARCA", () => {
    expect(phaseLabel("down", "ccma")).toBe("Calculando la deuda");
    expect(phaseLabel("done", "ccma")).toBe("Listo");
    expect(jobMessage("down", false, null, "ccma")).toBe("Calculando la deuda en ARCA…");
  });
});
