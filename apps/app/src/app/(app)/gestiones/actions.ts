"use server";

import { buenosAiresToday } from "@gestion-arca/arca";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ccmaPeriodCheck, periodIssues, type CcmaPeriodCheck } from "@/lib/gestion-period";
import { launchGestion, retryFailedJobs, type LaunchResult } from "@/lib/gestiones";
import { enqueueOperationJob } from "@/lib/queue";
import { getSessionUser, profileComplete } from "@/lib/session";

const SESSION_EXPIRED = "Tu sesión venció. Volvé a iniciar sesión.";
const PROFILE_INCOMPLETE = "Completá tu perfil para lanzar gestiones.";

type Failure = { ok: false; error: string };

/** The session user id, or the failure to return. The profile must be complete, like the pages. */
async function authorize(): Promise<{ userId: string } | Failure> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: SESSION_EXPIRED };
  if (!profileComplete(user)) return { ok: false, error: PROFILE_INCOMPLETE };
  return { userId: user.id };
}

export type LaunchGestionActionResult = LaunchResult;

/** Launches a gestión; the server re-validates everything (ownership, persons, params). */
export async function launchGestionAction(raw: unknown): Promise<LaunchGestionActionResult> {
  const auth = await authorize();
  if ("error" in auth) return auth;
  const result = await launchGestion(auth.userId, raw, enqueueOperationJob);
  if (result.ok) {
    revalidatePath("/gestiones");
    revalidatePath("/servicios");
    revalidatePath("/", "layout");
  }
  return result;
}

const periodSchema = z.object({ dateFrom: z.string(), dateTo: z.string() });

export type PeriodCheckResult = { ok: true; issues: string[] } | Failure;

/** Period problems as the operation sees them, for the live validation of the form. */
export async function checkGestionPeriodAction(raw: unknown): Promise<PeriodCheckResult> {
  const auth = await authorize();
  if ("error" in auth) return auth;
  const parsed = periodSchema.safeParse(raw);
  if (!parsed.success) return { ok: true, issues: ["Completá las dos fechas."] };
  return {
    ok: true,
    issues: periodIssues(parsed.data.dateFrom, parsed.data.dateTo, buenosAiresToday()),
  };
}

const ccmaPeriodSchema = z.object({ periodFrom: z.string(), periodTo: z.string() });

export type CcmaPeriodCheckResult = ({ ok: true } & CcmaPeriodCheck) | Failure;

/** CCMA period problems and month count as the operation sees them, for the live launcher. */
export async function checkCcmaPeriodAction(raw: unknown): Promise<CcmaPeriodCheckResult> {
  const auth = await authorize();
  if ("error" in auth) return auth;
  const parsed = ccmaPeriodSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Elegí el mes y el año de las dos puntas." };
  return { ok: true, ...ccmaPeriodCheck(parsed.data, buenosAiresToday()) };
}

const retrySchema = z.object({
  runId: z.string().min(1),
  jobIds: z.array(z.string().min(1)).optional(),
});

export type RetryActionResult = { ok: true; retried: number } | Failure;

/** Re-enqueues the failed jobs of one of the accountant's gestiones that a retry can fix. */
export async function retryGestionJobsAction(raw: unknown): Promise<RetryActionResult> {
  const auth = await authorize();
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
