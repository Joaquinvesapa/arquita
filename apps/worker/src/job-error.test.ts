import { ArcaError } from "@gestion-arca/arca";
import { describe, expect, it } from "vitest";

import { jobErrorCode } from "./job-error.ts";

describe("jobErrorCode", () => {
  it("stores the code of an ArcaError", () => {
    expect(jobErrorCode(new ArcaError("ARCA_UNAVAILABLE", "x"), false)).toBe("ARCA_UNAVAILABLE");
    expect(jobErrorCode(new ArcaError("INVALID_CREDENTIALS", "x"), false)).toBe(
      "INVALID_CREDENTIALS",
    );
  });

  it("stores INTERRUPTED for a shutdown, whatever error it caused", () => {
    expect(jobErrorCode(new ArcaError("BROWSER_CRASHED", "x"), true)).toBe("INTERRUPTED");
    expect(jobErrorCode(new Error("boom"), true)).toBe("INTERRUPTED");
    expect(jobErrorCode(undefined, true)).toBe("INTERRUPTED");
  });

  it("stores INTERNAL for an unknown error", () => {
    expect(jobErrorCode(new Error("boom"), false)).toBe("INTERNAL");
    expect(jobErrorCode("text", false)).toBe("INTERNAL");
  });
});
