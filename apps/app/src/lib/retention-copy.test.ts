import { describe, expect, it } from "vitest";

import {
  CONSTANCIA_RETENTION_HINT,
  EXPIRED_PDF_NOTE,
  filesDeletedCallout,
  FILES_DELETED_LABEL,
} from "./retention-copy.ts";

describe("retention copy (design/constancia-inscripcion artboards 02 and 03)", () => {
  it("labels a job whose files were deleted", () => {
    expect(FILES_DELETED_LABEL).toBe("Archivos eliminados");
  });

  it("explains the constancia retention in the run callout, with the way back to Clientes", () => {
    expect(filesDeletedCallout("constancia-inscripcion")).toEqual({
      title: "Los PDF de esta gestión ya se eliminaron",
      body: "Guardamos cada constancia hasta 90 días después de su vencimiento y después la borramos. Los trabajos y sus estados quedan acá. Si necesitás una constancia, pedila de nuevo desde la ficha del cliente.",
      link: { label: "Ir a Clientes", href: "/clientes" },
    });
  });

  it("adapts the callout to Mis Comprobantes: 6 months, relaunch from Gestiones", () => {
    expect(filesDeletedCallout("mis-comprobantes")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Guardamos los archivos de Mis Comprobantes 6 meses desde que se bajaron y después los borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Gestiones.",
      link: { label: "Ir a Gestiones", href: "/gestiones" },
    });
  });

  it("has the client view note and hint of artboard 03", () => {
    expect(EXPIRED_PDF_NOTE).toBe("El PDF ya se eliminó.");
    expect(CONSTANCIA_RETENTION_HINT).toBe(
      "Guardamos los PDF hasta 90 días después de su vencimiento; después se eliminan, pero la vigencia queda registrada y podés pedir una nueva. Acá ves la última constancia de cada persona. Las anteriores siguen en el detalle de la gestión donde se descargaron.",
    );
  });
});

describe("retention copy for Datos registrales (design/datos-registrales artboard 02)", () => {
  it("explains the 183 days and sends back to Servicios", () => {
    expect(filesDeletedCallout("datos-registrales")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Guardamos cada PDF de Datos registrales 183 días desde que se bajó y después lo borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});

describe("retention copy for CCMA (design/ccma)", () => {
  it("explains the 183 days and sends back to Servicios", () => {
    expect(filesDeletedCallout("ccma")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Guardamos cada Excel y PDF del CCMA 183 días desde que se bajó y después lo borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});
