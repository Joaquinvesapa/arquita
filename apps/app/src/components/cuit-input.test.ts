import { describe, expect, it } from "vitest";

import { maskCuitInput } from "./cuit-input.ts";

describe("maskCuitInput", () => {
  it("inserts dashes while typing", () => {
    expect(maskCuitInput("")).toBe("");
    expect(maskCuitInput("3")).toBe("3");
    expect(maskCuitInput("30")).toBe("30");
    expect(maskCuitInput("307")).toBe("30-7");
    expect(maskCuitInput("3071234567")).toBe("30-71234567");
    expect(maskCuitInput("30712345671")).toBe("30-71234567-1");
  });

  it("drops non digits and extra digits", () => {
    expect(maskCuitInput("30-7123abc4567-1999")).toBe("30-71234567-1");
  });
});
