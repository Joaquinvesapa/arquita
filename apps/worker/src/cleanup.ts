import { realpath, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { prisma } from "@gestion-arca/db";
import type { PgBoss } from "pg-boss";

/** pg-boss queue of the daily retention cleanup. */
export const CLEANUP_QUEUE = "artifact-retention-cleanup";
/** Every day at 03:00 Buenos Aires time, when no accountant is launching gestiones. */
export const CLEANUP_CRON = "0 3 * * *";
export const CLEANUP_TIMEZONE = "America/Argentina/Buenos_Aires";

const DEFAULT_BATCH_SIZE = 100;

export interface CleanupDeps {
  storageDir: string;
  /** Artifacts with `deleteAfter` before this are due. */
  now?: Date;
  batchSize?: number;
  /** Receives counts only: never paths, names or CUITs. */
  log: (message: string) => void;
}

export interface CleanupResult {
  /** Rows removed (their file is gone or was already missing). */
  deleted: number;
  /** Rows kept because their stored path is outside STORAGE_DIR. */
  skipped: number;
  /** Rows kept because the file could not be removed or the row could not be updated. */
  failed: number;
}

const within = (root: string, target: string) => {
  const rel = relative(root, target);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

/**
 * Real path of a stored file when it stays strictly inside the storage dir (lexically and after
 * resolving symlinked directories), `{ missing: true }` when its folder is gone, else null. The last
 * component is not resolved: unlink removes a symlink itself, never its target.
 */
async function insideStorage(
  root: string,
  storedPath: string,
): Promise<{ path: string } | { missing: true } | null> {
  const target = resolve(root, storedPath);
  if (!within(root, target)) return null;
  let realParent: string;
  try {
    realParent = await realpath(dirname(target));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { missing: true };
    throw error;
  }
  const realTarget = join(realParent, basename(target));
  return within(await realpath(root), realTarget) ? { path: realTarget } : null;
}

/**
 * Deletes the artifacts whose retention is over: the file first (a missing file is fine), then the
 * row and the job's `filesDeletedAt` in one transaction, one artifact at a time, so a crash leaves
 * at most one row whose file is gone, which the next run deletes. Registration certificates keep
 * their vigencia and verificador (their artifact link becomes null).
 *
 * `filesDeletedAt` is set once the job has no artifact left, so a job that still has a file is
 * never shown as emptied.
 */
export async function cleanupExpiredArtifacts(deps: CleanupDeps): Promise<CleanupResult> {
  const root = resolve(deps.storageDir);
  const now = deps.now ?? new Date();
  const batchSize = deps.batchSize ?? DEFAULT_BATCH_SIZE;
  const result: CleanupResult = { deleted: 0, skipped: 0, failed: 0 };

  // Ordered by id and paged with a cursor: rows kept by a skip or failure are not revisited.
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.artifact.findMany({
      where: { deleteAfter: { lt: now }, ...(cursor ? { id: { gt: cursor } } : {}) },
      orderBy: { id: "asc" },
      take: batchSize,
      select: { id: true, jobId: true, path: true },
    });
    if (batch.length === 0) break;
    cursor = batch.at(-1)!.id;

    for (const artifact of batch) {
      try {
        const target = await insideStorage(root, artifact.path);
        if (target === null) {
          result.skipped += 1;
          continue;
        }
        if ("path" in target)
          await unlink(target.path).catch((error: unknown) => {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          });
        await prisma.$transaction(async (tx) => {
          await tx.artifact.deleteMany({ where: { id: artifact.id } });
          const left = await tx.artifact.count({ where: { jobId: artifact.jobId } });
          if (left === 0) {
            await tx.operationJob.update({
              where: { id: artifact.jobId },
              data: { filesDeletedAt: now },
            });
          }
        });
        result.deleted += 1;
      } catch {
        result.failed += 1;
      }
    }
  }
  deps.log(`cleanup: deleted=${result.deleted} skipped=${result.skipped} failed=${result.failed}`);
  return result;
}

/** Creates the cleanup queue, schedules it daily and runs it in this worker. */
export async function startCleanup(
  boss: PgBoss,
  deps: Pick<CleanupDeps, "storageDir" | "log">,
): Promise<void> {
  await boss.createQueue(CLEANUP_QUEUE);
  await boss.schedule(CLEANUP_QUEUE, CLEANUP_CRON, {}, { tz: CLEANUP_TIMEZONE });
  await boss.work(CLEANUP_QUEUE, async () => {
    await cleanupExpiredArtifacts(deps);
  });
}
