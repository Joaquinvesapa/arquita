import { z } from "zod";

/**
 * pg-boss queue consumed by apps/worker. One message = one OperationJob.
 * Replaces the old "operation-job" queue: pg-boss cannot change the policy of
 * an existing queue.
 */
export const OPERATION_JOB_QUEUE = "arca-operation-job";

/** Retries after the first attempt for retryable failures (ARCA_UNAVAILABLE, BROWSER_CRASHED). */
export const OPERATION_JOB_RETRY_LIMIT = 2;
export const OPERATION_JOB_MAX_ATTEMPTS = OPERATION_JOB_RETRY_LIMIT + 1;

/**
 * `singleton` + a per-client `singletonKey` allows only one active job per
 * client, so two logins with the same clave never run at once. The heartbeat
 * detects a dead worker sooner than the expiration.
 *
 * `createQueue` does not update an existing queue: changing these options
 * later needs `boss.updateQueue` (and the policy cannot change at all).
 */
export const OPERATION_JOB_QUEUE_OPTIONS = {
  policy: "singleton",
  retryLimit: OPERATION_JOB_RETRY_LIMIT,
  retryDelay: 60,
  retryBackoff: true,
  retryDelayMax: 900,
  heartbeatSeconds: 60,
  expireInSeconds: 3_600,
} as const;

/** Options every producer must pass to `boss.send` for this queue. */
export function operationJobSendOptions(clientId: string): { singletonKey: string } {
  return { singletonKey: clientId };
}

/**
 * Error stored on a job requeued because the worker shut down mid-run. The app
 * tells it apart from ARCA failures ("ARCA no está respondiendo").
 */
export const JOB_INTERRUPTED_MESSAGE = "Interrumpido por un reinicio, se va a reintentar";

export const operationJobMessageSchema = z.object({
  jobId: z.string().min(1),
});

export type OperationJobMessage = z.infer<typeof operationJobMessageSchema>;
