import { describe, expect, it } from "vitest";

import { EXPIRED_PDF_NOTE, filesDeletedCallout, FILES_DELETED_LABEL } from "./retention-copy.ts";

describe("retention copy (design/constancia-inscripcion artboards 02 and 03)", () => {
  it("labels a job whose files were deleted", () => {
    expect(FILES_DELETED_LABEL).toBe("Archivos eliminados");
  });

  it("tells how to get a new constancia, with the way back to Clientes", () => {
    expect(filesDeletedCallout("constancia-inscripcion")).toEqual({
      title: "Los PDF de esta gestión ya se eliminaron",
      body: "Pedí una nueva desde la ficha del cliente.",
      link: { label: "Ir a Clientes", href: "/clientes" },
    });
  });

  it("sends Mis Comprobantes back to Gestiones to relaunch", () => {
    expect(filesDeletedCallout("mis-comprobantes")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Gestiones.",
      link: { label: "Ir a Gestiones", href: "/gestiones" },
    });
  });

  it("has the client view note of artboard 03", () => {
    expect(EXPIRED_PDF_NOTE).toBe("El PDF ya se eliminó.");
  });
});

describe("retention copy for Datos registrales (design/datos-registrales artboard 02)", () => {
  it("sends back to Servicios to relaunch", () => {
    expect(filesDeletedCallout("datos-registrales")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});

describe("retention copy for CCMA (design/ccma)", () => {
  it("sends back to Servicios to relaunch", () => {
    expect(filesDeletedCallout("ccma")).toEqual({
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    });
  });
});
