import { describe, expect, it } from "vitest";

import {
  fullName,
  isProfileComplete,
  validateEmail,
  validateFirstName,
  validateLastName,
} from "./profile.ts";

describe("validateFirstName / validateLastName", () => {
  it("require a non-blank value", () => {
    expect(validateFirstName("")).toBe("Ingresá tu nombre");
    expect(validateFirstName("   ")).toBe("Ingresá tu nombre");
    expect(validateLastName("")).toBe("Ingresá tu apellido");
    expect(validateLastName("  ")).toBe("Ingresá tu apellido");
  });

  it("accept a value", () => {
    expect(validateFirstName("Lucía")).toBeNull();
    expect(validateLastName("Ferrari")).toBeNull();
  });

  it("reject values longer than 80 characters", () => {
    expect(validateFirstName("a".repeat(81))).toBe("El nombre puede tener hasta 80 caracteres");
    expect(validateLastName("a".repeat(81))).toBe("El apellido puede tener hasta 80 caracteres");
    expect(validateFirstName("a".repeat(80))).toBeNull();
  });
});

describe("validateEmail", () => {
  it("requires a value", () => {
    expect(validateEmail("")).toBe("Ingresá tu email");
    expect(validateEmail("   ")).toBe("Ingresá tu email");
  });

  it("requires the @ and a domain", () => {
    const message = "Revisá el email: falta la @ o el dominio";
    expect(validateEmail("lucia")).toBe(message);
    expect(validateEmail("lucia@")).toBe(message);
    expect(validateEmail("lucia@estudio")).toBe(message);
    expect(validateEmail("lu cia@estudio.com")).toBe(message);
  });

  it("rejects .invalid addresses, including the placeholder domain", () => {
    expect(validateEmail("x@users.invalid")).toBe("Usá un email real");
    expect(validateEmail("x@algo.INVALID")).toBe("Usá un email real");
  });

  it("accepts a real email", () => {
    expect(validateEmail("lucia@estudioferrari.com.ar")).toBeNull();
    expect(validateEmail("  lucia@estudioferrari.com.ar ")).toBeNull();
  });
});

describe("isProfileComplete", () => {
  const complete = { firstName: "Lucía", lastName: "Ferrari", email: "lucia@estudio.com" };

  it("is true with names and a real email", () => {
    expect(isProfileComplete(complete)).toBe(true);
  });

  it("is false when a name is missing or blank", () => {
    expect(isProfileComplete({ ...complete, firstName: null })).toBe(false);
    expect(isProfileComplete({ ...complete, firstName: undefined })).toBe(false);
    expect(isProfileComplete({ ...complete, firstName: "  " })).toBe(false);
    expect(isProfileComplete({ ...complete, lastName: "" })).toBe(false);
  });

  it("is false with the placeholder email", () => {
    expect(isProfileComplete({ ...complete, email: "lferrari@users.invalid" })).toBe(false);
    expect(isProfileComplete({ ...complete, email: "LFERRARI@USERS.INVALID" })).toBe(false);
  });
});

describe("fullName", () => {
  it("joins the trimmed first and last name", () => {
    expect(fullName(" Lucía ", "Ferrari ")).toBe("Lucía Ferrari");
  });
});

describe("validateEmail / isProfileComplete (regressions)", () => {
  it("rejects reserved .invalid domains whatever the case", () => {
    expect(validateEmail("X@Foo.INVALID")).toBe("Usá un email real");
  });

  it("rejects an email without a dotted domain", () => {
    expect(validateEmail("juan@dominio")).toBe("Revisá el email: falta la @ o el dominio");
  });

  it("is incomplete with the placeholder email in any case", () => {
    expect(isProfileComplete({ firstName: "A", lastName: "B", email: "A@USERS.INVALID" })).toBe(
      false,
    );
  });
});
