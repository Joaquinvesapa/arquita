"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { launchGestion } from "@/lib/gestiones";
import { enqueueOperationJob } from "@/lib/queue";
import { getSessionUser, profileComplete } from "@/lib/session";

const SESSION_EXPIRED = "Tu sesión venció. Volvé a iniciar sesión.";
const PROFILE_INCOMPLETE = "Completá tu perfil para lanzar gestiones.";
const BAD_INPUT = "No pudimos pedir la constancia. Probá de nuevo.";

/** Same id as the operation in @gestion-arca/arca; not imported so this stays light. */
const CONSTANCIA_OPERATION = "constancia-inscripcion";

const requestSchema = z.object({
  clientId: z.string().min(1),
  cuits: z.array(z.string().min(1)).min(1),
});

export type ConstanciaActionResult = { ok: false; error: string };

/**
 * "Pedir una nueva" / "Pedir las N que lo necesitan" in the client view: one request creates a
 * normal gestión (S7) of the constancia operation for the chosen persons and sends the
 * accountant to it. `launchGestion` re-validates ownership, persons and the client's state.
 * Only a failure returns; success redirects.
 */
export async function requestConstanciasAction(raw: unknown): Promise<ConstanciaActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: SESSION_EXPIRED };
  if (!profileComplete(user)) return { ok: false, error: PROFILE_INCOMPLETE };

  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: BAD_INPUT };

  const result = await launchGestion(
    user.id,
    {
      operation: CONSTANCIA_OPERATION,
      targets: [{ clientId: parsed.data.clientId, cuits: parsed.data.cuits }],
    },
    enqueueOperationJob,
  );
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/gestiones");
  revalidatePath(`/clientes/${parsed.data.clientId}`);
  redirect(`/gestiones/${result.runId}`);
}
