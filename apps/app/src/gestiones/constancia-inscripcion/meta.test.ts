import { describe, expect, it } from "vitest";

import { filesDeletedCallout } from "@/lib/retention-copy";

import { gestionMeta, operationTitle, phaseLabel } from "../metas.ts";
import { constanciaInscripcion } from "./meta.ts";

describe("constancia de inscripción meta", () => {
  it("says Generando PDF for the working phase and keeps every other label", () => {
    expect(phaseLabel("down", "constancia-inscripcion")).toBe("Generando PDF");
    expect(phaseLabel("done", "constancia-inscripcion")).toBe("Listo");
  });

  it("estimates the constancia run from clients and persons", () => {
    expect(constanciaInscripcion.estimate({ clients: 0, persons: 0, kinds: 1 })).toBeNull();
    expect(constanciaInscripcion.estimate({ clients: 1, persons: 1, kinds: 1 })).toEqual({
      low: 20,
      high: 120,
    });
    expect(constanciaInscripcion.estimate({ clients: 3, persons: 4, kinds: 1 })).toEqual({
      low: 2 * 45 + 4 * 20,
      high: 2 * 120 + 4 * 120,
    });
  });

  it("is titled as the artboard does", () => {
    expect(operationTitle("constancia-inscripcion", "Descargar constancia de inscripción")).toBe(
      "Constancia de inscripción",
    );
  });

  it("has its own line under the launcher title", () => {
    expect(gestionMeta("constancia-inscripcion").subtitle).toBe(
      "Un PDF por persona. Monotributistas: también la de Opción.",
    );
  });

  it("tells how to get a new constancia, with the way back to Clientes", () => {
    expect(filesDeletedCallout("constancia-inscripcion")).toEqual({
      title: "Los PDF de esta gestión ya se eliminaron",
      body: "Pedí una nueva desde la ficha del cliente.",
      link: { label: "Ir a Clientes", href: "/clientes" },
    });
  });
});
