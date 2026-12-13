import { describe, expect, it } from "vitest";

import { isUniqueViolation, uniqueViolationMentions } from "./prisma-errors.ts";

const adapterError = (field: string) => ({
  code: "P2002",
  meta: { driverAdapterError: { cause: { constraint: { fields: [field] } } } },
});

describe("isUniqueViolation", () => {
  it("is true only for P2002 errors", () => {
    expect(isUniqueViolation({ code: "P2002" })).toBe(true);
    expect(isUniqueViolation({ code: "P2025" })).toBe(false);
    expect(isUniqueViolation(new Error("boom"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("P2002")).toBe(false);
  });
});

describe("uniqueViolationMentions", () => {
  it("reads meta.target (array or string) when present", () => {
    expect(uniqueViolationMentions({ code: "P2002", meta: { target: ["email"] } }, "email")).toBe(
      true,
    );
    expect(
      uniqueViolationMentions({ code: "P2002", meta: { target: "user_username_key" } }, "username"),
    ).toBe(true);
    expect(
      uniqueViolationMentions({ code: "P2002", meta: { target: ["email"] } }, "username"),
    ).toBe(false);
  });

  it("falls back to the serialized meta of the pg driver adapter", () => {
    expect(uniqueViolationMentions(adapterError("email"), "email")).toBe(true);
    expect(uniqueViolationMentions(adapterError("username"), "username")).toBe(true);
    expect(uniqueViolationMentions(adapterError("email"), "username")).toBe(false);
  });

  it("is false for other errors or a missing meta", () => {
    expect(uniqueViolationMentions({ code: "P2002" }, "email")).toBe(false);
    expect(uniqueViolationMentions({ code: "P2025", meta: { target: ["email"] } }, "email")).toBe(
      false,
    );
    expect(uniqueViolationMentions(undefined, "email")).toBe(false);
  });
});
