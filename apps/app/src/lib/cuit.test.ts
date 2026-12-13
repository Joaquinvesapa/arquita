import { describe, expect, it } from "vitest";

import { formatCuit, isValidCuit, normalizeCuit } from "./cuit.ts";

/** Builds an 11-digit CUIT from a 10-digit prefix and an explicit check digit. */
const withDigit = (prefix: string, digit: number) => `${prefix}${digit}`;

describe("normalizeCuit", () => {
  it("strips every non-digit", () => {
    expect(normalizeCuit("30-71234567-1")).toBe("30712345671");
    expect(normalizeCuit(" 30 7123 4567.1 ")).toBe("30712345671");
    expect(normalizeCuit("abc")).toBe("");
  });
});

describe("formatCuit", () => {
  it("formats 11 digits as XX-XXXXXXXX-X", () => {
    expect(formatCuit("30712345671")).toBe("30-71234567-1");
    expect(formatCuit("30-71234567-1")).toBe("30-71234567-1");
  });

  it("returns the digits unformatted when there are not exactly 11", () => {
    expect(formatCuit("3071234")).toBe("3071234");
    expect(formatCuit("")).toBe("");
  });
});

describe("isValidCuit", () => {
  it.each(["30-71234567-1", "20-28456123-7", "27-31987456-4", "30712345671"])(
    "accepts %s",
    (cuit) => {
      expect(isValidCuit(cuit)).toBe(true);
    },
  );

  it("rejects a wrong check digit", () => {
    expect(isValidCuit("30-71234567-2")).toBe(false);
    expect(isValidCuit("20-28456123-0")).toBe(false);
  });

  it("rejects when 11 - (sum mod 11) is 10, whatever the last digit is", () => {
    // 20-00000001: sum = 2*5 + 1*2 = 12 -> 12 mod 11 = 1 -> 10 -> no valid digit exists.
    for (let digit = 0; digit <= 9; digit += 1) {
      expect(isValidCuit(withDigit("2000000001", digit))).toBe(false);
    }
  });

  it("maps 11 - 0 = 11 to check digit 0", () => {
    // 20-00000006: sum = 22 -> 22 mod 11 = 0 -> 11 -> check digit 0.
    expect(isValidCuit("20-00000006-0")).toBe(true);
    expect(isValidCuit("20-00000006-1")).toBe(false);
  });

  it("rejects input that does not have exactly 11 digits", () => {
    expect(isValidCuit("")).toBe(false);
    expect(isValidCuit("3071234567")).toBe(false);
    expect(isValidCuit("307123456712")).toBe(false);
  });
});
