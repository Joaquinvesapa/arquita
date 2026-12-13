import { describe, expect, it } from "vitest";

import { parseConstanciaText } from "./parse.ts";

describe("parseConstanciaText", () => {
  it("reads the vigencia with tabs and multiple spaces", () => {
    const parsed = parseConstanciaText(
      "Vigencia de la presente constancia:\t 01-12-2026 \t a   31-12-2026\nOtro texto",
    );
    expect(parsed.validFrom).toBe("2026-12-01");
    expect(parsed.validUntil).toBe("2026-12-31");
  });

  it("reads the hora and verificador with tabs and multiple spaces", () => {
    const parsed = parseConstanciaText("Hora\t 09:05:33 \t  Verificador   123456789012");
    expect(parsed.issuedAt).toBe("09:05:33");
    expect(parsed.verifier).toBe("123456789012");
  });

  it("returns nulls for what the text does not hold", () => {
    expect(parseConstanciaText("CONSTANCIA DE INSCRIPCION")).toEqual({
      validFrom: null,
      validUntil: null,
      verifier: null,
      issuedAt: null,
    });
  });

  it("nulls an impossible date", () => {
    const parsed = parseConstanciaText(
      "Vigencia de la presente constancia: 31-02-2026 a 31-12-2026",
    );
    expect(parsed.validFrom).toBeNull();
    expect(parsed.validUntil).toBe("2026-12-31");
  });
});
