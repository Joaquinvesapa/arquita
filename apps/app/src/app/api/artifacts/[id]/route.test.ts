import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const owned = new Map<
  string,
  { id: string; fileName: string; mimeType: string; sizeBytes: number; path: string }
>();
let folder = "";

vi.mock("@/lib/session", () => ({ getSessionUser: () => Promise.resolve({ id: "u" }) }));
vi.mock("@/lib/artifacts", async () => ({
  ...(await vi.importActual<typeof import("@/lib/artifacts")>("@/lib/artifacts")),
  getOwnedArtifact: (_userId: string, id: string) => Promise.resolve(owned.get(id) ?? null),
  resolveArtifactPath: (_dir: string, path: string) => Promise.resolve(join(folder, path)),
}));

describe("artifact download route content types", () => {
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "artifact-route-"));
    const files: [string, string, string][] = [
      ["pdf", "constancia.pdf", "application/pdf"],
      ["csv", "a.csv", "text/csv"],
      ["xlsx", "a.xlsx", XLSX],
      ["html", "a.html", "text/html"],
      ["ccma-xlsx", "CCMA_20000000001_2026-01_2026-12.xlsx", XLSX],
      ["ccma-pdf", "CCMA_20000000001_2026-01_2026-12.pdf", "application/pdf"],
    ];
    for (const [id, fileName, mimeType] of files) {
      await writeFile(join(folder, fileName), "contenido");
      owned.set(id, { id, fileName, mimeType, sizeBytes: 9, path: fileName });
    }
  });

  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function download(id: string) {
    const route = await import("./route.ts");
    return route.GET(new Request("http://x"), { params: Promise.resolve({ id }) } as never);
  }

  it("serves a PDF as application/pdf, still as an attachment", async () => {
    const res = await download("pdf");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="constancia\.pdf"/,
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await res.text()).toBe("contenido");
  });

  it("keeps CSV and Excel as they were and any other stored type as octet-stream", async () => {
    expect((await download("csv")).headers.get("content-type")).toBe("text/csv");
    expect((await download("xlsx")).headers.get("content-type")).toBe(XLSX);
    expect((await download("html")).headers.get("content-type")).toBe("application/octet-stream");
  });

  it("serves the CCMA Excel and PDF with their types and file names", async () => {
    const xlsx = await download("ccma-xlsx");
    expect(xlsx.headers.get("content-type")).toBe(XLSX);
    expect(xlsx.headers.get("content-disposition")).toMatch(
      /^attachment; filename="CCMA_20000000001_2026-01_2026-12\.xlsx"/,
    );
    const pdf = await download("ccma-pdf");
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toMatch(
      /^attachment; filename="CCMA_20000000001_2026-01_2026-12\.pdf"/,
    );
  });
});
