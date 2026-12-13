import { mkdir, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";

import {
  deleteAfterFor,
  type ArcaOperation,
  type ArtifactInput,
  type SavedArtifact,
} from "@gestion-arca/arca";

/** Reduces an arbitrary name to a single safe path segment. */
export function sanitizeFileName(name: string): string {
  const base = basename(name.replaceAll("\\", "/"));
  const cleaned = base
    .replace(/[^\w.\- ]+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 200) : "file";
}

function safeSegment(value: string): string {
  if (!/^[\w-]+$/.test(value)) throw new Error("Invalid storage path segment");
  return value;
}

export function createArtifactSaver(storageDir: string, runId: string, jobId: string) {
  const root = resolve(storageDir);
  return async function saveArtifact(input: ArtifactInput): Promise<SavedArtifact> {
    const fileName = sanitizeFileName(input.fileName);
    const target = resolve(root, safeSegment(runId), safeSegment(jobId), fileName);
    const rel = relative(root, target);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new Error("Path traversal rejected");
    await mkdir(resolve(target, ".."), { recursive: true });
    await writeFile(target, input.data);
    return {
      kind: input.kind,
      path: join(safeSegment(runId), safeSegment(jobId), fileName),
      fileName,
      mimeType: input.mimeType,
      sizeBytes: input.data.byteLength,
    };
  };
}

/** A saved artifact with the date from which the daily cleanup may delete it. */
export type StoredArtifact = SavedArtifact & { deleteAfter: Date };

/**
 * Wraps a saver so every artifact leaves with the `deleteAfter` its operation's declared
 * retention gives, fixed at the moment it is saved. A kind the operation did not declare throws
 * before anything is written: there is no "keep forever".
 */
export function withRetention(
  operation: Pick<ArcaOperation, "id" | "retention">,
  save: (input: ArtifactInput) => Promise<SavedArtifact>,
  now: () => Date = () => new Date(),
): (input: ArtifactInput) => Promise<StoredArtifact> {
  return async (input) => {
    const deleteAfter = deleteAfterFor(operation, input, now());
    return { ...(await save(input)), deleteAfter };
  };
}
