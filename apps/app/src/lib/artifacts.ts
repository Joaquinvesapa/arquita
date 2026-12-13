import "server-only";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";

import { prisma } from "@gestion-arca/db";
import { Zip, ZipDeflate } from "fflate";

import { isPublicOperation, publicOperationIds } from "./gestion-operations.ts";

/**
 * Where the worker writes artifacts (its STORAGE_DIR, default `./storage` relative to
 * apps/worker). The app reads from the same folder: in production both mount the same
 * volume with an absolute STORAGE_DIR. A relative STORAGE_DIR is always relative to the
 * worker's folder (that is where the worker resolves it), so it is resolved against
 * `../worker` from the app's `cwd`; with STORAGE_DIR unset the app looks in the worker's
 * default folder.
 */
export function storageDirFromEnv(env: Record<string, string | undefined>, cwd: string): string {
  const workerDir = resolve(cwd, "../worker");
  const configured = env.STORAGE_DIR?.trim();
  if (configured) return resolve(workerDir, configured);
  return resolve(workerDir, "storage");
}

export function artifactStorageDir(): string {
  // Runtime location (a mounted volume), not a project file: keep it out of the build trace.
  return resolve(/* turbopackIgnore: true */ storageDirFromEnv(process.env, process.cwd()));
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/**
 * Resolves `relativePath` (as stored in Artifact.path) to an existing file strictly inside
 * `storageDir`, or null. Rejects absolute paths, `..` segments and symlinks that leave the
 * folder (the check runs on the real paths).
 */
export async function resolveArtifactPath(
  storageDir: string,
  relativePath: string,
): Promise<string | null> {
  if (relativePath === "" || relativePath.includes("\0") || isAbsolute(relativePath)) return null;
  const root = resolve(storageDir);
  const lexical = resolve(root, relativePath);
  if (!isInside(root, lexical)) return null;
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(root), realpath(lexical)]);
    if (!isInside(realRoot, realTarget)) return null;
    if (!(await stat(realTarget)).isFile()) return null;
    return realTarget;
  } catch {
    return null;
  }
}

export interface OwnedArtifact {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Relative to the storage directory: never sent to the browser. */
  path: string;
}

/**
 * The artifact when it belongs to a gestión of the accountant (artifact → job → run →
 * user, never an internal operation's); another accountant's artifact behaves exactly like a missing one.
 */
export function getOwnedArtifact(
  userId: string,
  artifactId: string,
): Promise<OwnedArtifact | null> {
  return prisma.artifact.findFirst({
    where: {
      id: artifactId,
      job: { run: { userId, operationType: { in: publicOperationIds() } } },
    },
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, path: true },
  });
}

/** Content-Disposition value for a download, safe against header injection. */
export function attachmentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\w.\- ]+/g, "_") || "archivo";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export interface RunArtifactFile {
  fileName: string;
  path: string;
}

/** File name of "Descargar todo (ZIP)": the operation's name and the run's last 8 characters. */
export function runZipName(operationType: string, runId: string): string {
  const prefix =
    operationType === "constancia-inscripcion" ||
    operationType === "datos-registrales" ||
    operationType === "ccma"
      ? operationType
      : "mis-comprobantes";
  return `${prefix}_${runId.slice(-8)}.zip`;
}

/** The operation of a gestión of the accountant, or null when it is not theirs. */
export async function getOwnedRunOperation(userId: string, runId: string): Promise<string | null> {
  const run = await prisma.operationRun.findFirst({
    where: { id: runId, userId, operationType: { in: publicOperationIds() } },
    select: { operationType: true },
  });
  return run?.operationType ?? null;
}

/** The files of a run the accountant owns; null when the run is not theirs. */
export async function listRunArtifacts(
  userId: string,
  runId: string,
): Promise<RunArtifactFile[] | null> {
  const run = await prisma.operationRun.findFirst({
    where: { id: runId, userId },
    select: {
      operationType: true,
      jobs: {
        where: { status: "SUCCEEDED" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          artifacts: { orderBy: { fileName: "asc" }, select: { fileName: true, path: true } },
        },
      },
    },
  });
  if (!run || !isPublicOperation(run.operationType)) return null;
  return run.jobs.flatMap((job) => job.artifacts);
}

/** A safe entry name from a stored file name: basename only, safe characters, never empty. */
export function sanitizeZipName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const safe = base
    .replace(/[^\w.\- ]+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return safe === "" ? "archivo" : safe;
}

/**
 * Sanitized, unique names inside the ZIP: a repeated one gets a numeric suffix before its
 * extension.
 */
export function uniqueZipNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((original) => {
    const name = sanitizeZipName(original);
    const dot = name.lastIndexOf(".");
    let candidate = name;
    for (let n = 2; used.has(candidate); n += 1) {
      candidate = dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`;
    }
    used.add(candidate);
    return candidate;
  });
}

/** The files that exist inside `storageDir`: what a ZIP of them would actually hold. */
export async function resolvableArtifacts(
  storageDir: string,
  files: readonly RunArtifactFile[],
): Promise<RunArtifactFile[]> {
  const found = await Promise.all(files.map((file) => resolveArtifactPath(storageDir, file.path)));
  return files.filter((_, index) => found[index] !== null);
}

/**
 * Streams a ZIP of the given files (resolved under `storageDir`, skipping any that is
 * missing or outside it). Built on the fly: nothing is written to disk.
 */
export function zipArtifactStream(
  storageDir: string,
  files: readonly RunArtifactFile[],
): ReadableStream<Uint8Array> {
  const names = uniqueZipNames(files.map((file) => file.fileName));
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const zip = new Zip((error, chunk, final) => {
        if (error) {
          controller.error(error);
          return;
        }
        controller.enqueue(chunk);
        if (final) controller.close();
      });
      void (async () => {
        for (const [index, file] of files.entries()) {
          const absolute = await resolveArtifactPath(storageDir, file.path);
          if (!absolute) continue;
          const entry = new ZipDeflate(names[index] ?? "archivo", { level: 6 });
          zip.add(entry);
          for await (const chunk of createReadStream(/* turbopackIgnore: true */ absolute)) {
            entry.push(chunk as Uint8Array, false);
          }
          entry.push(new Uint8Array(0), true);
        }
        zip.end();
      })().catch((error: unknown) => controller.error(error));
    },
  });
}
