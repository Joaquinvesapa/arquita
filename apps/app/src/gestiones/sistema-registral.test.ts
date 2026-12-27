import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { constanciaServer } from "./constancia-inscripcion/server.ts";
import { datosRegistralesServer } from "./datos-registrales/server.ts";

describe("Sistema registral", () => {
  it("lets both of its gestiones use the persons holding it, and nobody else", () => {
    for (const { holdsService } of [constanciaServer, datosRegistralesServer]) {
      expect(holdsService(["Mis Comprobantes", " SISTEMA  registral "])).toBe(true);
      expect(holdsService(["Mis Comprobantes", "CCMA", "Sistema registral web"])).toBe(false);
      // Unlike the client page, an accent makes it another service here.
      expect(holdsService(["Sistema Régistral"])).toBe(false);
    }
  });
});
