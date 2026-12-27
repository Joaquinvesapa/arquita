import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

describe("the worker of a copy (ARCA_WORKER=off)", () => {
  it("says why it does not start and how to turn it on, and ends without an error", () => {
    const { status, stdout, stderr } = spawnSync("node", ["src/index.ts"], {
      cwd: new URL("..", import.meta.url),
      encoding: "utf8",
      timeout: 20_000,
      env: {
        PATH: process.env.PATH,
        ARCA_WORKER: "off",
        // Nothing answers there: it must not even try.
        DATABASE_URL: "postgresql://u:p@127.0.0.1:9/none",
        CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      },
    });
    expect(stderr).toBe("");
    expect(status).toBe(0);
    expect(stdout.trim().split("\n")).toEqual([
      expect.stringMatching(/one ARCA session at a time.*ARCA_WORKER=on in \.env/),
    ]);
  }, 30_000);
});
