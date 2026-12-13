import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const session = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => session.user }));

/**
 * The download routes against a real Postgres and a throw-away storage folder: auth,
 * ownership, hostile stored paths and the ZIP. Opt in with CLIENTS_DB_TEST=1 and DATABASE_URL.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);
const OWN = "20284561237";

describe.skipIf(!enabled)("artifact download routes (database)", () => {
  const tag = randomUUID().slice(0, 8);
  const userA = `rt-a-${tag}`;
  const userB = `rt-b-${tag}`;
  let db: typeof import("@gestion-arca/db");
  let storage: string;
  let outside: string;
  let previousStorageDir: string | undefined;
  let runId: string;
  let jobId: string;

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    const clients = await import("./clients.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
    storage = await mkdtemp(join(tmpdir(), "arca-route-storage-"));
    outside = await mkdtemp(join(tmpdir(), "arca-route-outside-"));
    previousStorageDir = process.env.STORAGE_DIR;
    process.env.STORAGE_DIR = storage;

    const created = await clients.createClientForUser(
      userA,
      { name: "Cliente", cuit: OWN, ivaCondition: null, clave: "clave-secreta" },
      randomBytes(32),
    );
    if (!created.ok) throw new Error("setup failed");
    const run = await db.prisma.operationRun.create({
      data: {
        userId: userA,
        operationType: "mis-comprobantes",
        params: {},
        jobs: { create: { clientId: created.id, targetCuit: OWN, status: "SUCCEEDED" } },
      },
      include: { jobs: true },
    });
    runId = run.id;
    jobId = run.jobs[0]!.id;
  });

  afterAll(async () => {
    if (previousStorageDir === undefined) delete process.env.STORAGE_DIR;
    else process.env.STORAGE_DIR = previousStorageDir;
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
    await Promise.all([
      rm(storage, { recursive: true, force: true }),
      rm(outside, { recursive: true, force: true }),
    ]);
  });

  function artifact(path: string, fileName: string, mimeType = "text/csv") {
    return db.prisma.artifact.create({
      data: { jobId, kind: "k", path, fileName, mimeType, sizeBytes: 1 },
    });
  }

  it("serves, refuses and zips with the right authorization", async () => {
    await writeFile(join(outside, "secret.txt"), "TOP-SECRET");
    await mkdir(join(storage, runId, jobId), { recursive: true });
    await writeFile(join(storage, runId, jobId, "ok.csv"), "a;b\n1;2\n");
    await symlink(join(outside, "secret.txt"), join(storage, runId, jobId, "link.csv"));
    const outsideName = basename(outside);

    const good = await artifact(
      `${runId}/${jobId}/ok.csv`,
      'ok"\r\nSet-Cookie: x=1.csv',
      "text/html",
    );
    const hostile = [
      await artifact(`../${outsideName}/secret.txt`, "traversal.csv"),
      await artifact(join(outside, "secret.txt"), "absolute.csv"),
      await artifact(`${runId}/${jobId}/link.csv`, "symlink.csv"),
      await artifact(runId, "directory.csv"),
      await artifact(`${runId}/../../${outsideName}/secret.txt`, "middle.csv"),
    ];

    const single = await import("../app/api/artifacts/[id]/route.ts");
    const zipRoute = await import("../app/api/artifacts/runs/[runId]/zip/route.ts");
    const download = (id: string) =>
      single.GET(new Request("http://x"), { params: Promise.resolve({ id }) } as never);
    const zip = (id: string) =>
      zipRoute.GET(new Request("http://x"), { params: Promise.resolve({ runId: id }) } as never);

    session.user = null;
    expect((await download(good.id)).status).toBe(401);
    expect((await zip(runId)).status).toBe(401);

    session.user = { id: userB };
    expect((await download(good.id)).status).toBe(404);
    expect((await zip(runId)).status).toBe(404);

    session.user = { id: userA };
    const res = await download(good.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; /);
    expect(res.headers.get("content-disposition")).not.toMatch(/[\r\n]/);
    expect(await res.text()).toBe("a;b\n1;2\n");

    const refusals: [number, string][] = [];
    for (const bad of hostile) {
      const refused = await download(bad.id);
      refusals.push([refused.status, await refused.text()]);
    }
    expect(refusals).toEqual(hostile.map(() => [404, ""]));

    const archive = await zip(runId);
    expect(archive.status).toBe(200);
    const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    expect(Object.keys(files)).toHaveLength(1);
    expect(
      Object.values(files)
        .map((file) => strFromU8(file))
        .join(""),
    ).not.toContain("TOP-SECRET");
    for (const name of Object.keys(files)) expect(name).not.toMatch(/[/\\\r\n"]/);
  });

  it("answers 404 instead of an empty ZIP when none of the run's files can be resolved", async () => {
    const clients = await import("./clients.ts");
    const created = await clients.createClientForUser(
      userA,
      { name: "Sin archivos", cuit: "20111111112", ivaCondition: null, clave: "clave-secreta" },
      randomBytes(32),
    );
    if (!created.ok) throw new Error("setup failed");
    const run = await db.prisma.operationRun.create({
      data: {
        userId: userA,
        operationType: "mis-comprobantes",
        params: {},
        jobs: {
          create: { clientId: created.id, targetCuit: "20111111112", status: "SUCCEEDED" },
        },
      },
      include: { jobs: true },
    });
    await db.prisma.artifact.create({
      data: {
        jobId: run.jobs[0]!.id,
        kind: "k",
        path: `${run.id}/${run.jobs[0]!.id}/missing.csv`,
        fileName: "missing.csv",
        mimeType: "text/csv",
        sizeBytes: 1,
      },
    });
    const zipRoute = await import("../app/api/artifacts/runs/[runId]/zip/route.ts");
    session.user = { id: userA };
    const res = await zipRoute.GET(new Request("http://x"), {
      params: Promise.resolve({ runId: run.id }),
    } as never);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });

  it("downloads a Mis Comprobantes file before its deleteAfter and answers 404 once the cleanup removed it", async () => {
    await mkdir(join(storage, runId, jobId), { recursive: true });
    await writeFile(join(storage, runId, jobId, "kept.csv"), "a;b\n");
    const kept = await db.prisma.artifact.create({
      data: {
        jobId,
        kind: "mis-comprobantes-emitidos-csv",
        path: `${runId}/${jobId}/kept.csv`,
        fileName: "kept.csv",
        mimeType: "text/csv",
        sizeBytes: 4,
        deleteAfter: new Date(Date.now() + 183 * 86_400_000),
      },
    });
    const single = await import("../app/api/artifacts/[id]/route.ts");
    const download = () =>
      single.GET(new Request("http://x"), { params: Promise.resolve({ id: kept.id }) } as never);
    session.user = { id: userA };

    const before = await download();
    expect(before.status).toBe(200);
    expect(await before.text()).toBe("a;b\n");

    // What the worker's cleanup does: the row goes (the file may already be gone).
    await db.prisma.artifact.delete({ where: { id: kept.id } });
    const after = await download();
    expect(after.status).toBe(404);
    expect(await after.text()).toBe("");
  });
});
