import { describe, expect, it } from "vitest";

import { makeClient } from "@/test/launcher-client";

import { constanciaInscripcion } from "./constancia-inscripcion/meta.ts";
import { datosRegistrales } from "./datos-registrales/meta.ts";

describe("Sistema registral", () => {
  const person = makeClient().persons[0]!;

  it("lets both of its gestiones use the persons holding it, and nobody else", () => {
    for (const { canUse } of [constanciaInscripcion, datosRegistrales]) {
      expect(canUse({ ...person, registral: true, hasService: false, ccma: false })).toBe(true);
      expect(canUse({ ...person, registral: false })).toBe(false);
    }
  });
});
