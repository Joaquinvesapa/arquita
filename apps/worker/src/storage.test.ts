import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getOperation } from "@gestion-arca/arca";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createArtifactSaver, sanitizeFileName, withRetention } from "./storage.ts";

describe("sanitizeFileName", () => {
  it("strips directories and traversal", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("..\\..\\win.ini")).toBe("win.ini");
    expect(sanitizeFileName("/abs/path/a.csv")).toBe("a.csv");
  });
  it("replaces unsafe characters and never returns empty", () => {
    expect(sanitizeFileName("a b*?.csv")).toBe("a b_.csv");
    expect(sanitizeFileName("..")).toBe("file");
    expect(sanitizeFileName("")).toBe("file");
  });
});

describe("createArtifactSaver", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "arca-storage-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes under runId/jobId and returns a relative path", async () => {
    const save = createArtifactSaver(dir, "run1", "job1");
    const saved = await save({
      kind: "csv",
      fileName: "../../evil.csv",
      mimeType: "text/csv",
      data: new TextEncoder().encode("hi"),
    });
    expect(saved.path).toBe(join("run1", "job1", "evil.csv"));
    expect(saved.sizeBytes).toBe(2);
    expect(await readFile(join(dir, saved.path), "utf8")).toBe("hi");
  });

  it("rejects traversal in run/job ids", async () => {
    const save = createArtifactSaver(dir, "..", "job1");
    await expect(
      save({ kind: "x", fileName: "a", mimeType: "text/plain", data: new Uint8Array() }),
    ).rejects.toThrow("Invalid storage path segment");
  });
});

describe("withRetention", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "arca-retention-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const now = () => new Date("2026-12-04T10:00:00.000Z");
  const pdf = (expiresOn?: string | null) => ({
    kind: "constancia-inscripcion-pdf",
    fileName: "c.pdf",
    mimeType: "application/pdf",
    data: new Uint8Array([1]),
    expiresOn,
  });

  it("fixes deleteAfter when the file is saved: vencimiento + 90 days", async () => {
    const save = withRetention(
      getOperation("constancia-inscripcion"),
      createArtifactSaver(dir, "run1", "job1"),
      now,
    );
    const saved = await save(pdf("2027-01-03"));
    expect(saved.deleteAfter).toEqual(new Date("2027-04-03T00:00:00.000Z"));
    expect(existsSync(join(dir, saved.path))).toBe(true);
  });

  it("falls back to creation + 120 days without a vencimiento", async () => {
    const save = withRetention(
      getOperation("constancia-inscripcion"),
      createArtifactSaver(dir, "run1", "job1"),
      now,
    );
    expect((await save(pdf(null))).deleteAfter).toEqual(new Date("2027-04-03T10:00:00.000Z"));
  });

  it("keeps Mis Comprobantes files 183 days after the download", async () => {
    const save = withRetention(
      getOperation("mis-comprobantes"),
      createArtifactSaver(dir, "run1", "job1"),
      now,
    );
    const saved = await save({
      kind: "mis-comprobantes-emitidos-xlsx",
      fileName: "a.xlsx",
      mimeType: "x",
      data: new Uint8Array([1]),
    });
    expect(saved.deleteAfter).toEqual(new Date("2027-06-05T10:00:00.000Z"));
  });

  it("refuses a kind without declared retention and writes nothing", async () => {
    const save = withRetention(
      getOperation("mis-comprobantes"),
      createArtifactSaver(dir, "run1", "job1"),
      now,
    );
    await expect(save({ ...pdf(), kind: "mystery" })).rejects.toThrow(
      'Operation "mis-comprobantes" saved an artifact of kind "mystery" without declaring its retention',
    );
    expect(existsSync(join(dir, "run1"))).toBe(false);
  });
});
