import "server-only";
import { getSessionUser, profileComplete } from "@/lib/session";

const SESSION_EXPIRED = "Tu sesión venció. Volvé a iniciar sesión.";
const PROFILE_INCOMPLETE = "Completá tu perfil para lanzar gestiones.";

export type ActionFailure = { ok: false; error: string };

/** The session user id, or the failure to return. The profile must be complete, like the pages. */
export async function authorizeGestion(): Promise<{ userId: string } | ActionFailure> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: SESSION_EXPIRED };
  if (!profileComplete(user)) return { ok: false, error: PROFILE_INCOMPLETE };
  return { userId: user.id };
}
