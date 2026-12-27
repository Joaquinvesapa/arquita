import { describe, expect, it } from "vitest";

import { PHASE_LABELS } from "@/lib/gestion-states";
import { historyDetail } from "@/lib/gestiones-history";
import { filesDeletedCallout } from "@/lib/retention-copy";
import { makeRun } from "@/test/history-run";
import { makeClient } from "@/test/launcher-client";

import { operationTitle, phaseLabel } from "../metas.ts";
import { kindsFor, kindsLabel, misComprobantes } from "./meta.ts";

describe("kindsLabel", () => {
  it("names the chosen kinds", () => {
    expect(kindsLabel(["emitidos"])).toBe("Emitidos");
    expect(kindsLabel(["recibidos"])).toBe("Recibidos");
    expect(kindsLabel(["emitidos", "recibidos"])).toBe("Emitidos y recibidos");
  });
});

describe("Mis Comprobantes meta", () => {
  it("maps the tipo choice to the operation kinds", () => {
    expect(kindsFor("emitidos")).toEqual(["emitidos"]);
    expect(kindsFor("recibidos")).toEqual(["recibidos"]);
    expect(kindsFor("ambos")).toEqual(["emitidos", "recibidos"]);
  });

  it("can use the persons holding its service, and nobody else", () => {
    const person = makeClient().persons[0]!;
    expect(
      misComprobantes.canUse({ ...person, hasService: true, registral: false, ccma: false }),
    ).toBe(true);
    expect(misComprobantes.canUse({ ...person, hasService: false })).toBe(false);
  });

  it("keeps the operation's own name in its detail", () => {
    expect(operationTitle("mis-comprobantes", "Descargar Mis Comprobantes")).toBe(
      "Descargar Mis Comprobantes",
    );
  });

  it("says Descargando while it works in ARCA", () => {
    expect(phaseLabel("down", "mis-comprobantes")).toBe(PHASE_LABELS.down);
  });

  it("describes a run by its kinds in the history", () => {
    expect(historyDetail(makeRun({ kinds: ["emitidos"] }), 1)).toBe("Emitidos · 1 cliente");
  });

  it("uses the accepted provisional formula", () => {
    // (clientes - 1) * 45-120 s + 15-40 s per person per tipo
    expect(misComprobantes.estimate({ clients: 3, persons: 4, kinds: 2 })).toEqual({
      low: 2 * 45 + 4 * 2 * 15,
      high: 2 * 120 + 4 * 2 * 40,
    });
    expect(misComprobantes.estimate({ clients: 0, persons: 0, kinds: 2 })).toBeNull();
  });

  it("sends Mis Comprobantes back to Gestiones to relaunch", () => {
    expect(filesDeletedCallout("mis-comprobantes")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Gestiones.",
      link: { label: "Ir a Gestiones", href: "/gestiones" },
    });
  });
});
