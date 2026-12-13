"use server";

import { credentialsKeyFromEnv } from "@gestion-arca/crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  validateClientInput,
  type ClientErrors,
  type ClientWriteResult,
} from "@/lib/client-validation";
import { createClientForUser, setClientActiveForUser, updateClientForUser } from "@/lib/clients";
import { requestCredentialCheck } from "@/lib/credential-checks";
import { enqueueOperationJob } from "@/lib/queue";
import { requestRelationsSync } from "@/lib/relations-sync";
import { getSessionUser, profileComplete } from "@/lib/session";

export type ClientActionResult = ClientWriteResult;
export type { ClientErrors };

const SESSION_EXPIRED = "Tu sesión venció. Volvé a iniciar sesión.";
const PROFILE_INCOMPLETE = "Completá tu perfil para gestionar clientes.";
const BAD_INPUT = "No pudimos guardar el cliente. Probá de nuevo.";
const KEY_UNAVAILABLE = "No pudimos guardar la clave fiscal. Probá de nuevo más tarde.";

const fieldsSchema = z.object({
  name: z.string(),
  cuit: z.string(),
  ivaCondition: z.string(),
  clave: z.string(),
  /** "Tiene relaciones además de la suya". */
  hasRelations: z.boolean(),
});
const createSchema = fieldsSchema;
const updateSchema = fieldsSchema.extend({
  id: z.string().min(1),
  /** True when the user chose to replace the stored clave ("Mantener la clave guardada" off). */
  changeKey: z.boolean(),
  /** "Cliente activo", saved in the same transaction as the data. */
  active: z.boolean(),
});
const toggleSchema = z.object({ id: z.string().min(1), active: z.boolean() });
const checkSchema = z.object({ id: z.string().min(1) });

const CHECK_FAILED = "No pudimos iniciar la prueba. Probá de nuevo en unos minutos.";
const RELATIONS_FAILED = "No pudimos iniciar la lectura. Probá de nuevo en unos minutos.";

export type RelationsSyncActionResult =
  | { ok: true; started: boolean }
  | { ok: false; error: string };

export type CredentialCheckActionResult =
  | { ok: true; started: boolean }
  | { ok: false; error: string };

/** The session user id, or the failure to return. The profile must be complete (S2). */
async function authorize(): Promise<{ userId: string } | { error: ClientWriteResult }> {
  const user = await getSessionUser();
  if (!user) return { error: { ok: false, errors: {}, formError: SESSION_EXPIRED } };
  if (!profileComplete(user)) {
    return { error: { ok: false, errors: {}, formError: PROFILE_INCOMPLETE } };
  }
  return { userId: user.id };
}

/** Reads the encryption key once. Never throws, never leaks why it failed. */
function readKey(): Buffer | null {
  try {
    return credentialsKeyFromEnv();
  } catch {
    return null;
  }
}

function revalidateClient(id: string): void {
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  revalidatePath(`/clientes/${id}/editar`);
}

/**
 * After a save that needs a read (check newly on, or relations never read), starts the read.
 * The client is already saved: a read that cannot start never fails the save, it only means
 * `readRelations` is false and the client page offers the button.
 */
async function startRelationsAfterSave(
  userId: string,
  result: ClientActionResult,
): Promise<ClientActionResult> {
  if (!result.ok || !result.readRelations) return result;
  try {
    const started = await requestRelationsSync(userId, result.id, enqueueOperationJob);
    return { ...result, readRelations: started.ok };
  } catch {
    // Never return or log the error: database errors can echo query arguments.
    return { ...result, readRelations: false };
  }
}

export async function createClient(raw: unknown): Promise<ClientActionResult> {
  const auth = await authorize();
  if ("error" in auth) return auth.error;

  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: {}, formError: BAD_INPUT };
  const validation = validateClientInput(parsed.data, { mode: "create" });
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const { clave, ...values } = validation.values;
  if (clave === null) return { ok: false, errors: {}, formError: BAD_INPUT };

  const key = readKey();
  if (!key) return { ok: false, errors: {}, formError: KEY_UNAVAILABLE };

  const created = await createClientForUser(auth.userId, { ...values, clave }, key);
  const result = await startRelationsAfterSave(auth.userId, created);
  if (result.ok) {
    revalidatePath("/clientes");
    revalidatePath(`/clientes/${result.id}`);
  }
  return result;
}

export async function updateClient(raw: unknown): Promise<ClientActionResult> {
  const auth = await authorize();
  if ("error" in auth) return auth.error;

  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: {}, formError: BAD_INPUT };
  const { id, changeKey, active, ...fields } = parsed.data;
  const validation = validateClientInput(fields, { mode: "edit", changeKey });
  if (!validation.ok) return { ok: false, errors: validation.errors };

  let key: Buffer | null = null;
  if (validation.values.clave !== null) {
    key = readKey();
    if (!key) return { ok: false, errors: {}, formError: KEY_UNAVAILABLE };
  }

  const updated = await updateClientForUser(auth.userId, id, { ...validation.values, active }, key);
  const result = await startRelationsAfterSave(auth.userId, updated);
  if (result.ok) revalidateClient(id);
  return result;
}

export async function setClientActive(raw: unknown): Promise<ClientActionResult> {
  const auth = await authorize();
  if ("error" in auth) return auth.error;

  const parsed = toggleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: {}, formError: BAD_INPUT };

  const result = await setClientActiveForUser(auth.userId, parsed.data.id, parsed.data.active);
  if (result.ok) revalidateClient(parsed.data.id);
  return result;
}

/**
 * "Probar clave" (design/prueba-clave-fiscal/04): hands an internal verify-credential job to the
 * worker, which logs in to ARCA (or reuses a live session) and records the outcome. Scoped to the
 * session user's clients; while a check is queued or running it starts nothing.
 */
export async function testClientCredential(raw: unknown): Promise<CredentialCheckActionResult> {
  const auth = await authorize();
  if ("error" in auth) {
    return {
      ok: false,
      error: auth.error.ok ? CHECK_FAILED : (auth.error.formError ?? CHECK_FAILED),
    };
  }

  const parsed = checkSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: CHECK_FAILED };

  try {
    const result = await requestCredentialCheck(auth.userId, parsed.data.id, enqueueOperationJob);
    if (!result.ok) return { ok: false, error: result.error };
    revalidatePath(`/clientes/${parsed.data.id}`);
    return result;
  } catch {
    // Never return or log the error: database errors can echo query arguments.
    return { ok: false, error: CHECK_FAILED };
  }
}

/**
 * "Actualizar relaciones" (design/mis-comprobantes/04): hands an internal sync-relations job to
 * the worker, which logs in to ARCA and reads the persons the client's clave represents.
 * Scoped to the session user's clients; while a read is queued or running it starts nothing.
 */
export async function syncClientRelations(raw: unknown): Promise<RelationsSyncActionResult> {
  const auth = await authorize();
  if ("error" in auth) {
    return {
      ok: false,
      error: auth.error.ok ? RELATIONS_FAILED : (auth.error.formError ?? RELATIONS_FAILED),
    };
  }

  const parsed = checkSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: RELATIONS_FAILED };

  try {
    const result = await requestRelationsSync(auth.userId, parsed.data.id, enqueueOperationJob);
    if (!result.ok) return { ok: false, error: result.error };
    revalidatePath(`/clientes/${parsed.data.id}`);
    return result;
  } catch {
    // Never return or log the error: database errors can echo query arguments.
    return { ok: false, error: RELATIONS_FAILED };
  }
}
