import { describe, expect, it } from "vitest";

import { initialsFor, profileInitials } from "./display-name.ts";

describe("initialsFor", () => {
  it("uses the first letters of the first two words of the name", () => {
    expect(initialsFor("lucía ferrari", "lferrari")).toBe("LF");
    expect(initialsFor("Ana María López", "ana")).toBe("AM");
  });

  it("falls back to the username when there is no name", () => {
    expect(initialsFor("", "lferrari")).toBe("L");
    expect(initialsFor("   ", "lferrari")).toBe("L");
  });

  it("falls back to ? when there is nothing", () => {
    expect(initialsFor("", null)).toBe("?");
  });
});

describe("profileInitials", () => {
  it("uses the first letter of the first name and of the last name", () => {
    expect(profileInitials("Ana María", "López", "ana")).toBe("AL");
    expect(profileInitials("lucía", "ferrari", "lf")).toBe("LF");
  });

  it("falls back to the username when both names are missing", () => {
    expect(profileInitials(null, null, "t1tester")).toBe("T");
    expect(profileInitials("  ", "", "t1tester")).toBe("T");
    expect(profileInitials(null, null, null)).toBe("?");
  });

  it("uses whichever name exists", () => {
    expect(profileInitials("Lucía", null, "x")).toBe("L");
  });
});
