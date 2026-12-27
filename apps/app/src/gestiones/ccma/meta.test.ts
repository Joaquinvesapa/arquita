import { describe, expect, it } from "vitest";

import { failureAdvice, isRetryableFailure } from "@/lib/gestion-states";
import { filterGestionesHistory, historyDetail, runTexts } from "@/lib/gestiones-history";
import { filesDeletedCallout } from "@/lib/retention-copy";
import { buildServiceCatalog } from "@/lib/services-catalog";
import { makeRun } from "@/test/history-run";
import { makeClient } from "@/test/launcher-client";

import { operationTitle, phaseLabel } from "../metas.ts";
import { ccma as ccmaMeta, CCMA_OPERATION_ID, holdsCcma } from "./meta.ts";

describe("ccma meta (design/ccma)", () => {
  it("can use the persons holding its service, and nobody else", () => {
    const person = makeClient().persons[0]!;
    expect(ccmaMeta.canUse({ ...person, ccma: true, hasService: false, registral: false })).toBe(
      true,
    );
    expect(ccmaMeta.canUse({ ...person, ccma: false })).toBe(false);
  });

  it("has its operation id and is titled «CCMA»", () => {
    expect(CCMA_OPERATION_ID).toBe("ccma");
    expect(operationTitle("ccma", "CCMA: cuenta corriente de monotributistas y autónomos")).toBe(
      "CCMA",
    );
  });

  it("never retries a NO_CCMA job nor sends it to the clave or the relations", () => {
    expect(isRetryableFailure("x", "NO_CCMA")).toBe(false);
    expect(failureAdvice("x", "NO_CCMA")).toBeNull();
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
  });

  it("sends back to Servicios to relaunch", () => {
    expect(filesDeletedCallout("ccma")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});

describe("buildServiceCatalog for CCMA (design/ccma)", () => {
  it("has its own card: «CCMA», cuenta corriente, Excel y PDF de ARCA", () => {
    const catalog = buildServiceCatalog(
      [
        {
          id: "ccma",
          label: "CCMA: cuenta corriente de monotributistas y autónomos",
          description: "Bajá la deuda de ARCA de un período.",
        },
      ],
      [makeClient({ id: "c1" }), makeClient({ id: "c2", active: false })],
    );

    expect(catalog).toEqual([
      {
        id: "ccma",
        title: "CCMA",
        description: "Bajá la deuda de ARCA de un período.",
        eyebrow: "Cuenta corriente",
        category: "Cuenta corriente",
        output: "Excel y PDF de ARCA",
        icon: "sheet",
        readyClients: 1,
      },
    ]);
  });
});

describe("CCMA in the history (design/ccma)", () => {
  const ccma = makeRun({
    id: "r9",
    operationId: "ccma",
    operationLabel: "CCMA: cuenta corriente de monotributistas y autónomos",
    dateFrom: "",
    dateTo: "",
    kinds: [],
    ccma: { periodFrom: "2026-01", periodTo: "2026-12", outputs: ["xlsx", "pdf"] },
  });

  it("describes the run by its outputs, like the others by what they get", () => {
    expect(historyDetail(ccma, 2)).toBe("Excel + PDF de ARCA · 2 clientes");
  });

  it("is found by its period and its outputs", () => {
    const items = [makeRun(), ccma];
    const find = (query: string) =>
      filterGestionesHistory({ items, query, service: "all", status: "all" }).map((i) => i.id);
    expect(find("01/2026")).toEqual(["r9"]);
    expect(find("pdf de arca")).toEqual(["r9"]);
    expect(find("CCMA")).toEqual(["r9"]);
  });

  it("says nothing of a run whose params cannot be read", () => {
    const unreadable = { ...ccma, ccma: null };
    expect(runTexts({ ...unreadable, clientsCount: 2 })).toEqual({
      gets: "",
      period: null,
      scope: "",
      search: ["", ""],
    });
    expect(historyDetail(unreadable, 2)).toBe(" · 2 clientes");
  });
});
