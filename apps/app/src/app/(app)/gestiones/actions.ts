"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { authorizeGestion, type ActionFailure } from "@/lib/gestion-auth";
import { launchGestion, retryFailedJobs, type LaunchResult } from "@/lib/gestiones";
import { enqueueOperationJob } from "@/lib/queue";

export type LaunchGestionActionResult = LaunchResult;

/** Launches a gestión; the server re-validates everything (ownership, persons, params). */
export async function launchGestionAction(raw: unknown): Promise<LaunchGestionActionResult> {
  const auth = await authorizeGestion();
  if ("error" in auth) return auth;
  const result = await launchGestion(auth.userId, raw, enqueueOperationJob);
  if (result.ok) {
    revalidatePath("/gestiones");
    revalidatePath("/servicios");
    revalidatePath("/", "layout");
  }
  return result;
}

const retrySchema = z.object({
  runId: z.string().min(1),
  jobIds: z.array(z.string().min(1)).optional(),
});

export type RetryActionResult = { ok: true; retried: number } | ActionFailure;

/** Re-enqueues the failed jobs of one of the accountant's gestiones that a retry can fix. */
export async function retryGestionJobsAction(raw: unknown): Promise<RetryActionResult> {
  const auth = await authorizeGestion();
  if ("error" in auth) return auth;
  const parsed = retrySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "No pudimos reintentar. Probá de nuevo." };
  const result = await retryFailedJobs(
    auth.userId,
    parsed.data.runId,
    enqueueOperationJob,
    parsed.data.jobIds,
  );
  if (result.ok) {
    revalidatePath("/gestiones");
    revalidatePath(`/gestiones/${parsed.data.runId}`);
    revalidatePath("/servicios");
    revalidatePath("/", "layout");
  }
  return result;
}
