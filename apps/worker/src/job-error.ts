import { ArcaError } from "@gestion-arca/arca";

/** Stored on a job that was interrupted by a worker shutdown. */
export const INTERRUPTED_CODE = "INTERRUPTED";
/** Stored when the failure is not an ArcaError. */
export const INTERNAL_CODE = "INTERNAL";

/**
 * The code stored in OperationJob.errorCode, so the app decides what to do with a failure
 * by code and never by its message: a shutdown interruption wins over whatever error it
 * caused; otherwise the ArcaError code, or INTERNAL for anything unknown.
 */
export function jobErrorCode(error: unknown, interrupted: boolean): string {
  if (interrupted) return INTERRUPTED_CODE;
  if (error instanceof ArcaError) return error.code;
  return INTERNAL_CODE;
}
