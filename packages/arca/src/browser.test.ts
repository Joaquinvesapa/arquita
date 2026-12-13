import { describe, expect, it } from "vitest";

import { browserLaunchOptions } from "./browser.ts";

describe("browserLaunchOptions", () => {
  it("uses the full Chromium build without custom flags", () => {
    expect(browserLaunchOptions({ headless: true })).toEqual({
      channel: "chromium",
      headless: true,
    });
    expect(browserLaunchOptions({ headless: false })).toEqual({
      channel: "chromium",
      headless: false,
    });
  });
});
