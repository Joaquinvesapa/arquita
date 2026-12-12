import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  resolveArtifactPath,
  runZipName,
  sanitizeZipName,
  storageDirFromEnv,
  uniqueZipNames,
} from "./artifacts.ts";

describe("resolveArtifactPath", () => {
  let root: string;
  let outside: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "artifacts-root-"));
    outside = await mkdtemp(join(tmpdir(), "artifacts-outside-"));
    await mkdir(join(root, "run1", "job1"), { recursive: true });
    await writeFile(join(root, "run1", "job1", "a.csv"), "x");
    await writeFile(join(outside, "secret.txt"), "secret");
    await symlink(outside, join(root, "run1", "link"));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it("resolves a relative path that is inside the storage directory", async () => {
    expect(await resolveArtifactPath(root, "run1/job1/a.csv")).toBe(
      join(root, "run1", "job1", "a.csv"),
    );
  });

  it.each(["../x", "run1/../../x", "/etc/passwd", "run1/job1/../../../x", "", "..", "a\0b"])(
    "rejects %j",
    async (bad) => {
      expect(await resolveArtifactPath(root, bad)).toBeNull();
    },
  );

  it("rejects a path that escapes through a symlink", async () => {
    expect(await resolveArtifactPath(root, "run1/link/secret.txt")).toBeNull();
  });

  it("rejects a file that does not exist", async () => {
    expect(await resolveArtifactPath(root, "run1/job1/missing.csv")).toBeNull();
  });
});

describe("storageDirFromEnv", () => {
  it("uses STORAGE_DIR when set", () => {
    expect(storageDirFromEnv({ STORAGE_DIR: "/data/storage" }, "/srv/app")).toBe("/data/storage");
  });

  it.each([
    ["./storage", "/repo/apps/worker/storage"],
    ["storage", "/repo/apps/worker/storage"],
    ["../shared/files", "/repo/apps/shared/files"],
  ])("resolves the relative STORAGE_DIR %s against the worker's folder", (configured, expected) => {
    expect(storageDirFromEnv({ STORAGE_DIR: configured }, "/repo/apps/app")).toBe(expected);
  });

  it("ignores a blank STORAGE_DIR", () => {
    expect(storageDirFromEnv({ STORAGE_DIR: "  " }, "/repo/apps/app")).toBe(
      "/repo/apps/worker/storage",
    );
  });

  it("falls back to the worker's default folder next to the app", () => {
    expect(storageDirFromEnv({}, "/repo/apps/app")).toBe("/repo/apps/worker/storage");
  });
});

describe("sanitizeZipName", () => {
  it("keeps a plain file name", () => {
    expect(sanitizeZipName("Mis Comprobantes_emitidos-1.csv")).toBe(
      "Mis Comprobantes_emitidos-1.csv",
    );
  });

  it("keeps the basename only, whatever separator and traversal it carries", () => {
    expect(sanitizeZipName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeZipName("/abs/olute/a.csv")).toBe("a.csv");
    expect(sanitizeZipName("..\\..\\win\\a.csv")).toBe("a.csv");
  });

  it("replaces unsafe characters and never returns an empty or dot name", () => {
    expect(sanitizeZipName('a"\r\nb:c*.csv')).toBe("a_b_c_.csv");
    expect(sanitizeZipName("")).toBe("archivo");
    expect(sanitizeZipName("..")).toBe("archivo");
    expect(sanitizeZipName("a/")).toBe("archivo");
    expect(sanitizeZipName(".hidden")).toBe("hidden");
  });
});

describe("uniqueZipNames", () => {
  it("sanitizes every name and keeps the result unique", () => {
    expect(uniqueZipNames(["a.csv", "x/a.csv", "../a.csv", "b"])).toEqual([
      "a.csv",
      "a-2.csv",
      "a-3.csv",
      "b",
    ]);
  });
});

describe("runZipName", () => {
  it("names the ZIP after the operation, with the run's last 8 characters", () => {
    expect(runZipName("mis-comprobantes", "0192-aaaa-bbbbccdd")).toBe(
      "mis-comprobantes_bbbbccdd.zip",
    );
    expect(runZipName("constancia-inscripcion", "0192-aaaa-bbbbccdd")).toBe(
      "constancia-inscripcion_bbbbccdd.zip",
    );
  });
});

describe("runZipName for Datos registrales", () => {
  it("names the ZIP datos-registrales_<last 8>.zip", () => {
    expect(runZipName("datos-registrales", "0192-aaaa-bbbbccdd")).toBe(
      "datos-registrales_bbbbccdd.zip",
    );
  });
});

describe("runZipName for CCMA", () => {
  it("names the ZIP ccma_<last 8>.zip", () => {
    expect(runZipName("ccma", "0192-aaaa-bbbbccdd")).toBe("ccma_bbbbccdd.zip");
  });
});
