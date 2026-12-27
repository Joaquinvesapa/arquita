import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { loadEnv } from "./env.ts";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
};

describe("loadEnv", () => {
  it("accepts a valid environment and applies defaults", () => {
    expect(loadEnv(base)).toMatchObject({ WORKER_CONCURRENCY: 1, HEADLESS: true });
  });

  it("runs unless ARCA_WORKER turns it off: only copy:up writes it", () => {
    expect(loadEnv(base).ARCA_WORKER).toBe("on");
    expect(loadEnv({ ...base, ARCA_WORKER: "on" }).ARCA_WORKER).toBe("on");
    expect(loadEnv({ ...base, ARCA_WORKER: "off" }).ARCA_WORKER).toBe("off");
  });

  it("rejects a placeholder encryption key without echoing its value", () => {
    expect(() => loadEnv({ ...base, CREDENTIALS_ENCRYPTION_KEY: "CHANGE_ME" })).toThrow(
      /CREDENTIALS_ENCRYPTION_KEY: must be 32 random bytes/,
    );
    expect(() => loadEnv({ ...base, CREDENTIALS_ENCRYPTION_KEY: "CHANGE_ME" })).not.toThrow(
      /CHANGE_ME/,
    );
  });
});
