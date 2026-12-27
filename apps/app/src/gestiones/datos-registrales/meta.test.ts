import { describe, expect, it, vi } from "vitest";

import { failureAdvice, isRetryableFailure, jobMessage } from "@/lib/gestion-states";
import {
  filterGestionesHistory,
  historyDetail,
  type HistoryItemInput,
} from "@/lib/gestiones-history";
import { filesDeletedCallout } from "@/lib/retention-copy";
import { buildServiceCatalog } from "@/lib/services-catalog";
import { makeRun } from "@/test/history-run";
import { makeClient } from "@/test/launcher-client";

vi.mock("server-only", () => ({}));

import { gestionMeta, operationTitle, phaseLabel } from "../metas.ts";
import { DATOS_REGISTRALES_OPERATION_ID, datosRegistrales } from "./meta.ts";
import { datosRegistralesServer } from "./server.ts";

describe("datos registrales (design/datos-registrales)", () => {
  it("has its operation id", () => {
    expect(DATOS_REGISTRALES_OPERATION_ID).toBe("datos-registrales");
  });

  it("has its own line under the launcher title", () => {
    expect(gestionMeta("datos-registrales").subtitle).toBe(
      "Un PDF por persona · se guarda 183 días.",
    );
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

  it("leaves the working step to the badge and shows the failure reason", () => {
    expect(jobMessage("down", false, null)).toBeNull();
    expect(jobMessage("fail", false, "ARCA no generó el reporte")).toBe(
      "ARCA no generó el reporte",
    );
  });

  it("estimates one PDF per person: 45-120 s between clients plus 20-60 s per person", () => {
    expect(datosRegistrales.estimate({ clients: 0, persons: 0, kinds: 1 })).toBeNull();
    expect(datosRegistrales.estimate({ clients: 1, persons: 1, kinds: 1 })).toEqual({
      low: 20,
      high: 60,
    });
    expect(datosRegistrales.estimate({ clients: 3, persons: 5, kinds: 1 })).toEqual({
      low: 2 * 45 + 5 * 20,
      high: 2 * 120 + 5 * 60,
    });
  });

  it("sends SERVICE_NOT_ENABLED to the relations and gives no advice for WRONG_PERSON", () => {
    expect(failureAdvice("x", "SERVICE_NOT_ENABLED")).toBe("relations");
    expect(failureAdvice("x", "WRONG_PERSON")).toBeNull();
    expect(isRetryableFailure("x", "WRONG_PERSON")).toBe(false);
  });

  it("sends back to Servicios to relaunch", () => {
    expect(filesDeletedCallout("datos-registrales")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});

describe("Datos registrales in the catalog", () => {
  it("shows it under Sistema registral with a PDF and counts clients with a registral person", () => {
    const person = makeClient().persons[0]!;
    const catalog = buildServiceCatalog(
      [
        {
          id: "datos-registrales",
          label: "Descargar datos registrales",
          description: "Reporte de datos registrales.",
        },
      ],
      [
        makeClient({ id: "c1" }),
        makeClient({ id: "c2", persons: [{ ...person, gestiones: ["mis-comprobantes"] }] }),
        makeClient({ id: "c3", active: false }),
      ],
    );
    expect(catalog).toEqual([
      expect.objectContaining({
        id: "datos-registrales",
        title: "Datos registrales",
        eyebrow: "Sistema registral",
        category: "Padrón",
        output: "PDF oficial",
        icon: "file",
        readyClients: 1,
      }),
    ]);
  });
});
describe("history of Datos registrales", () => {
  const items: HistoryItemInput[] = [
    makeRun({ id: "m1" }),
    makeRun({
      id: "d1",
      operationId: "datos-registrales",
      operationLabel: "Descargar datos registrales",
      texts: datosRegistralesServer.describeRun({}, 1),
      searchText: "Constructora Litoral S.A. 30709441238",
    }),
  ];

  const ids = (query: string) =>
    filterGestionesHistory({ items, query, service: "all", status: "all" }).map((x) => x.id);

  it("finds the run by its title and by «PDF oficial», like the constancia", () => {
    expect(ids("datos registrales")).toEqual(["d1"]);
    expect(ids("pdf oficial")).toEqual(["d1"]);
  });

  it("describes the run only by its clients", () => {
    const texts = datosRegistralesServer.describeRun({}, 3);
    expect(texts.scope).toBe("3 clientes · PDF oficial");
    expect(historyDetail({ texts }, 3)).toBe("3 clientes");
  });
});
