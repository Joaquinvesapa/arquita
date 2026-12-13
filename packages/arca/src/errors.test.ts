import { describe, expect, it } from "vitest";

import { ArcaError, classifyJobError } from "./errors.ts";

describe("ArcaError", () => {
  it("retries only transient failures", () => {
    expect(new ArcaError("ARCA_UNAVAILABLE", "x").retryable).toBe(true);
    expect(new ArcaError("BROWSER_CRASHED", "x").retryable).toBe(true);
    for (const code of [
      "INVALID_CREDENTIALS",
      "CAPTCHA_REQUIRED",
      "OTP_REQUIRED",
      "ACCOUNT_LOCKED",
      "UNEXPECTED_PAGE",
      "SERVICE_NOT_ENABLED",
      "PERSON_NOT_AVAILABLE",
      "WRONG_PERSON",
      "EXPORT_FORMAT_CHANGED",
    ] as const) {
      expect(new ArcaError(code, "x").retryable).toBe(false);
    }
  });

  it("does not flag the operation-level failures as needing a person", () => {
    for (const code of [
      "SERVICE_NOT_ENABLED",
      "PERSON_NOT_AVAILABLE",
      "WRONG_PERSON",
      "EXPORT_FORMAT_CHANGED",
    ] as const) {
      expect(new ArcaError(code, "x").needsHuman).toBe(false);
    }
  });

  it("flags the stop signals that need a person", () => {
    for (const code of ["CAPTCHA_REQUIRED", "OTP_REQUIRED", "ACCOUNT_LOCKED"] as const) {
      expect(new ArcaError(code, "x").needsHuman).toBe(true);
    }
    expect(new ArcaError("ARCA_UNAVAILABLE", "x").needsHuman).toBe(false);
    expect(new ArcaError("INVALID_CREDENTIALS", "x").needsHuman).toBe(false);
  });
});

describe("classifyJobError", () => {
  it("keeps ArcaErrors as they are", () => {
    const error = new ArcaError("INVALID_CREDENTIALS", "x");
    expect(classifyJobError(error, { browserConnected: false })).toBe(error);
  });

  it("turns a disconnected browser into a retryable BROWSER_CRASHED", () => {
    const classified = classifyJobError(new Error("boom"), { browserConnected: false });
    expect(classified?.code).toBe("BROWSER_CRASHED");
    expect(classified?.retryable).toBe(true);
  });

  it("recognizes Playwright crash and closed-target errors", () => {
    for (const message of [
      "page.goto: Target page, context or browser has been closed",
      "browser.newContext: Browser has been closed.",
      "page.click: Page crashed",
    ]) {
      expect(classifyJobError(new Error(message), { browserConnected: true })?.code).toBe(
        "BROWSER_CRASHED",
      );
    }
  });

  it("never keeps the Playwright error, whose call log can hold the typed clave", () => {
    const playwrightError = new Error(
      'locator.fill: Target page, context or browser has been closed\nCall log:\n  - fill("CANARY-x")',
    );
    const classified = classifyJobError(playwrightError, { browserConnected: false });
    expect(classified?.cause).toBeUndefined();
    // What a serializer like pg-boss's would see: own enumerable fields + message.
    expect(JSON.stringify(Object.entries(classified ?? {}))).not.toContain("CANARY-x");
    expect(classified?.message).not.toContain("CANARY-x");
  });

  it("leaves other errors unclassified", () => {
    expect(classifyJobError(new Error("nope"), { browserConnected: true })).toBeUndefined();
    expect(classifyJobError("text", { browserConnected: true })).toBeUndefined();
  });
});
