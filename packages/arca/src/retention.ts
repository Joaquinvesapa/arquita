import type { ArcaOperation } from "./operation.ts";

/**
 * How long a stored file is kept, declared per artifact kind by the operation that saves it:
 * - `expiry`: `days` after the vencimiento the artifact carries when saved (`expiresOn`).
 * - `created`: `days` after the artifact was saved, for files without a vencimiento.
 */
export type ArtifactRetention =
  | { from: "expiry"; days: number }
  | { from: "created"; days: number };

/** Retention of every artifact kind an operation saves. */
export type RetentionPolicy = Readonly<Record<string, ArtifactRetention>>;

/**
 * An `expiry` artifact saved without `expiresOn` (e.g. ARCA showed no vigencia) is kept this many
 * days after it was saved instead: the 90 days of the policy plus the 30 days a constancia lasts.
 */
export const EXPIRY_FALLBACK_DAYS = 120;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Retention an operation declared for a kind; throws when it declared none (never "forever"). */
export function retentionFor(
  operation: Pick<ArcaOperation, "id" | "retention">,
  kind: string,
): ArtifactRetention {
  const retention = Object.hasOwn(operation.retention, kind)
    ? operation.retention[kind]
    : undefined;
  if (!retention) {
    throw new Error(
      `Operation "${operation.id}" saved an artifact of kind "${kind}" without declaring its retention`,
    );
  }
  return retention;
}

/**
 * When the cleanup may delete an artifact, fixed at the moment it is saved. `expiresOn` is the
 * vencimiento as `YYYY-MM-DD`; it counts from that day's UTC midnight.
 */
export function deleteAfterFor(
  operation: Pick<ArcaOperation, "id" | "retention">,
  artifact: { kind: string; expiresOn?: string | null },
  savedAt: Date,
): Date {
  const retention = retentionFor(operation, artifact.kind);
  if (retention.from === "created") return new Date(savedAt.getTime() + retention.days * DAY_MS);
  if (artifact.expiresOn) {
    return new Date(Date.parse(`${artifact.expiresOn}T00:00:00.000Z`) + retention.days * DAY_MS);
  }
  return new Date(savedAt.getTime() + EXPIRY_FALLBACK_DAYS * DAY_MS);
}
