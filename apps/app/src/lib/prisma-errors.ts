/**
 * Pure helpers over Prisma error shapes (no Prisma import, so they are unit-testable).
 * Never log or return the error itself: Prisma errors can echo query arguments.
 */

interface UniqueViolation {
  code: "P2002";
  meta?: unknown;
}

function isUniqueViolationShape(error: unknown): error is UniqueViolation {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

/** True for a unique-constraint violation (P2002). */
export function isUniqueViolation(error: unknown): boolean {
  return isUniqueViolationShape(error);
}

/**
 * True when the unique violation involves `field`. Reads `meta.target` when present; with the pg
 * driver adapter it is absent and the violated fields live under `meta.driverAdapterError`, so the
 * serialized meta is checked instead.
 */
export function uniqueViolationMentions(error: unknown, field: string): boolean {
  if (!isUniqueViolationShape(error)) return false;
  const { meta } = error;
  if (meta === undefined || meta === null) return false;
  if (typeof meta === "object" && "target" in meta) {
    const { target } = meta;
    if (Array.isArray(target)) return target.join(",").includes(field);
    if (typeof target === "string") return target.includes(field);
  }
  try {
    return JSON.stringify(meta).includes(field);
  } catch {
    return false;
  }
}
