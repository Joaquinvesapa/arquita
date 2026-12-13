import { describe, expect, it } from "vitest";

import { validateClientInput } from "./client-validation.ts";

const valid = {
  name: "Almacén Don Pepe SRL",
  cuit: "30-71234567-1",
  ivaCondition: "RESPONSABLE_INSCRIPTO",
  clave: "s3creta",
};

describe("validateClientInput (create)", () => {
  it("accepts a complete input and returns normalized values", () => {
    expect(validateClientInput(valid, { mode: "create" })).toEqual({
      ok: true,
      values: {
        name: "Almacén Don Pepe SRL",
        cuit: "30712345671",
        ivaCondition: "RESPONSABLE_INSCRIPTO",
        clave: "s3creta",
        hasRelations: false,
      },
    });
  });

  it("trims the name and keeps the clave untouched", () => {
    const result = validateClientInput(
      { ...valid, name: "  Pepe  ", clave: " con espacios " },
      { mode: "create" },
    );
    expect(result).toMatchObject({
      ok: true,
      values: { name: "Pepe", clave: " con espacios " },
    });
  });

  it("requires the name", () => {
    expect(validateClientInput({ ...valid, name: "   " }, { mode: "create" })).toEqual({
      ok: false,
      errors: { name: "Ingresá el nombre o la razón social" },
    });
  });

  it("rejects a name that is too long", () => {
    const result = validateClientInput({ ...valid, name: "a".repeat(121) }, { mode: "create" });
    expect(result).toEqual({
      ok: false,
      errors: { name: "El nombre puede tener hasta 120 caracteres" },
    });
  });

  it.each(["", "3071234567", "307123456712", "abc"])("rejects CUIT %j by length", (cuit) => {
    expect(validateClientInput({ ...valid, cuit }, { mode: "create" })).toEqual({
      ok: false,
      errors: { cuit: "El CUIT tiene que tener 11 dígitos" },
    });
  });

  it("rejects a wrong check digit", () => {
    expect(validateClientInput({ ...valid, cuit: "30-71234567-2" }, { mode: "create" })).toEqual({
      ok: false,
      errors: { cuit: "El CUIT no es válido: revisá el último dígito" },
    });
  });

  it.each(["EXENTO", "monotributista", " "])("rejects IVA condition %j", (ivaCondition) => {
    expect(validateClientInput({ ...valid, ivaCondition }, { mode: "create" })).toEqual({
      ok: false,
      errors: { ivaCondition: "Elegí una condición válida" },
    });
  });

  it("stores an empty IVA condition as null (optional, L7)", () => {
    expect(validateClientInput({ ...valid, ivaCondition: "" }, { mode: "create" })).toMatchObject({
      ok: true,
      values: { ivaCondition: null },
    });
  });

  it("accepts MONOTRIBUTISTA and RESPONSABLE_INSCRIPTO", () => {
    expect(
      validateClientInput({ ...valid, ivaCondition: "MONOTRIBUTISTA" }, { mode: "create" }),
    ).toMatchObject({ ok: true, values: { ivaCondition: "MONOTRIBUTISTA" } });
    expect(validateClientInput(valid, { mode: "create" })).toMatchObject({
      ok: true,
      values: { ivaCondition: "RESPONSABLE_INSCRIPTO" },
    });
  });

  it("requires the clave", () => {
    expect(validateClientInput({ ...valid, clave: "" }, { mode: "create" })).toEqual({
      ok: false,
      errors: { clave: "Ingresá la clave fiscal" },
    });
  });

  it("reports every invalid field at once", () => {
    expect(
      validateClientInput({ name: "", cuit: "1", ivaCondition: "", clave: "" }, { mode: "create" }),
    ).toEqual({
      ok: false,
      errors: {
        name: "Ingresá el nombre o la razón social",
        cuit: "El CUIT tiene que tener 11 dígitos",
        clave: "Ingresá la clave fiscal",
      },
    });
  });
});

describe("validateClientInput (clave and CUIT edge cases)", () => {
  it("rejects a whitespace-only clave as missing, on create and on key change", () => {
    expect(validateClientInput({ ...valid, clave: "   " }, { mode: "create" })).toEqual({
      ok: false,
      errors: { clave: "Ingresá la clave fiscal" },
    });
    expect(
      validateClientInput({ ...valid, clave: " \t " }, { mode: "edit", changeKey: true }),
    ).toEqual({
      ok: false,
      errors: { clave: "Ingresá la clave nueva o mantené la guardada" },
    });
  });

  it("still stores a clave with surrounding spaces exactly as typed", () => {
    const result = validateClientInput({ ...valid, clave: " a b " }, { mode: "create" });
    expect(result.ok && result.values.clave).toBe(" a b ");
  });

  it("rejects a CUIT with characters other than digits, dashes, dots or spaces", () => {
    for (const cuit of ["abc20284561237xyz", "20-28456123-7x", "2028456123７"]) {
      expect(validateClientInput({ ...valid, cuit }, { mode: "create" })).toEqual({
        ok: false,
        errors: { cuit: "El CUIT tiene que tener 11 dígitos" },
      });
    }
  });

  it("accepts a CUIT with dots and spaces", () => {
    const result = validateClientInput({ ...valid, cuit: "20 28456123.7" }, { mode: "create" });
    expect(result.ok && result.values.cuit).toBe("20284561237");
  });
});

describe("validateClientInput (edit)", () => {
  it("does not touch the clave when no change was requested", () => {
    const result = validateClientInput(
      { ...valid, clave: "ignorada" },
      { mode: "edit", changeKey: false },
    );
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.values.clave).toBeNull();
  });

  it("returns the new clave when a change was requested", () => {
    const result = validateClientInput(valid, { mode: "edit", changeKey: true });
    expect(result.ok && result.values.clave).toBe("s3creta");
  });

  it("requires a non-empty clave when a change was requested", () => {
    expect(validateClientInput({ ...valid, clave: "" }, { mode: "edit", changeKey: true })).toEqual(
      {
        ok: false,
        errors: { clave: "Ingresá la clave nueva o mantené la guardada" },
      },
    );
  });

  it("still validates the other fields", () => {
    expect(
      validateClientInput({ ...valid, cuit: "30-71234567-2" }, { mode: "edit", changeKey: false }),
    ).toEqual({
      ok: false,
      errors: { cuit: "El CUIT no es válido: revisá el último dígito" },
    });
  });
});

describe("validateClientInput (relations)", () => {
  const relationsMessage =
    "Cargá la clave fiscal: la necesitamos para leer las relaciones en ARCA.";

  it("keeps hasRelations false when the input does not say", () => {
    expect(validateClientInput(valid, { mode: "create" })).toMatchObject({
      ok: true,
      values: { hasRelations: false },
    });
  });

  it("carries the check into the values", () => {
    expect(validateClientInput({ ...valid, hasRelations: true }, { mode: "create" })).toMatchObject(
      { ok: true, values: { hasRelations: true } },
    );
    expect(
      validateClientInput(
        { ...valid, clave: "", hasRelations: true },
        { mode: "edit", changeKey: false },
      ),
    ).toMatchObject({ ok: true, values: { hasRelations: true, clave: null } });
  });

  it("asks for the clave with the relations message when the check is on and there is none", () => {
    expect(
      validateClientInput({ ...valid, clave: "", hasRelations: true }, { mode: "create" }),
    ).toEqual({ ok: false, errors: { clave: relationsMessage } });
    expect(
      validateClientInput({ ...valid, clave: "  ", hasRelations: true }, { mode: "create" }),
    ).toEqual({ ok: false, errors: { clave: relationsMessage } });
  });

  it("keeps the plain clave messages when the check is off", () => {
    expect(validateClientInput({ ...valid, clave: "" }, { mode: "create" })).toEqual({
      ok: false,
      errors: { clave: "Ingresá la clave fiscal" },
    });
  });
});
