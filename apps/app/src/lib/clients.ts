import "server-only";
import { encryptSecret } from "@gestion-arca/crypto";
import { prisma, Prisma, type IvaCondition } from "@gestion-arca/db";

import {
  CLIENT_NOT_FOUND,
  duplicateCuitMessage,
  type ClientValues,
  type ClientWriteResult,
} from "./client-validation.ts";
import { credentialStatus, type CredentialStatus } from "./credential-status.ts";
import { normalizeCuit } from "./cuit.ts";
import { uniqueViolationMentions } from "./prisma-errors.ts";

/**
 * Server-side data access for clients (PRD AC-06). Every function takes the session user id and
 * scopes every query by it: another user's client behaves exactly like a missing one.
 *
 * Queries use explicit `select`s and NEVER select `passwordCiphertext`: callers only ever see the
 * state of the credential (lastLoginOk / lastLoginAt / updatedAt).
 */

export type ClientStatusFilter = "active" | "inactive" | "all";

export interface ListClientsOptions {
  /** Matches the name (case-insensitive) or the CUIT digits. */
  search?: string;
  /** Defaults to "all". */
  status?: ClientStatusFilter;
  /** "NONE" matches clients without condición IVA ("No aplica"). */
  ivaCondition?: IvaCondition | "NONE";
}

export interface ClientListItem {
  id: string;
  name: string;
  /** 11 digits; format with `formatCuit` for display. */
  cuit: string;
  ivaCondition: IvaCondition | null;
  active: boolean;
  credentialStatus: CredentialStatus;
}

export interface ClientCounts {
  active: number;
  inactive: number;
  all: number;
}

export interface ClientList {
  clients: ClientListItem[];
  /** Counts for the status chips; they respect `search` and `ivaCondition` but not `status`. */
  counts: ClientCounts;
}

export interface ClientDetail {
  id: string;
  name: string;
  cuit: string;
  ivaCondition: IvaCondition | null;
  active: boolean;
  /** "Tiene relaciones además de la suya". */
  hasRelations: boolean;
  /** Last good read of the relations from ARCA; null = never read. */
  relationsSyncedAt: Date | null;
  /** ArcaErrorCode of the last failed read; null after a success. */
  relationsSyncError: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Null only for rows without a stored clave (should not happen for clients created in-app). */
  credential: {
    status: CredentialStatus;
    lastLoginOk: boolean | null;
    lastLoginAt: Date | null;
    /** ArcaErrorCode of the last failed login other than a rejected clave; null when none. */
    lastLoginError: string | null;
    updatedAt: Date;
  } | null;
}

function filtersWhere(
  userId: string,
  { search, ivaCondition }: ListClientsOptions,
): Prisma.ClientWhereInput {
  const where: Prisma.ClientWhereInput = { userId };
  if (ivaCondition) where.ivaCondition = ivaCondition === "NONE" ? null : ivaCondition;
  const term = search?.trim();
  if (term) {
    const digits = normalizeCuit(term);
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      ...(digits ? [{ cuit: { contains: digits } }] : []),
    ];
  }
  return where;
}

export async function listClients(
  userId: string,
  options: ListClientsOptions = {},
): Promise<ClientList> {
  const base = filtersWhere(userId, options);
  const status = options.status ?? "all";
  const where: Prisma.ClientWhereInput =
    status === "all" ? base : { ...base, active: status === "active" };

  const [rows, active, inactive] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        cuit: true,
        ivaCondition: true,
        active: true,
        credential: { select: { lastLoginOk: true } },
      },
    }),
    prisma.client.count({ where: { ...base, active: true } }),
    prisma.client.count({ where: { ...base, active: false } }),
  ]);

  return {
    clients: rows.map((row) => ({
      id: row.id,
      name: row.name,
      cuit: row.cuit,
      ivaCondition: row.ivaCondition,
      active: row.active,
      credentialStatus: credentialStatus(row.credential?.lastLoginOk),
    })),
    counts: { active, inactive, all: active + inactive },
  };
}

/** One client for the view/edit screens, or null when it does not exist or is not the user's. */
export async function getClient(userId: string, id: string): Promise<ClientDetail | null> {
  const row = await prisma.client.findFirst({
    where: { id, userId },
    select: {
      id: true,
      name: true,
      cuit: true,
      ivaCondition: true,
      active: true,
      hasRelations: true,
      relationsSyncedAt: true,
      relationsSyncError: true,
      createdAt: true,
      updatedAt: true,
      credential: {
        select: { lastLoginOk: true, lastLoginAt: true, lastLoginError: true, updatedAt: true },
      },
    },
  });
  if (!row) return null;
  const { credential, ...client } = row;
  return {
    ...client,
    credential: credential
      ? { ...credential, status: credentialStatus(credential.lastLoginOk) }
      : null,
  };
}

/** Values written to a client; `hasRelations` left out keeps the stored check (create: off). */
export type ClientWriteValues = Omit<ClientValues, "hasRelations"> & { hasRelations?: boolean };

const GENERIC_ERROR = "No pudimos guardar el cliente. Probá de nuevo.";

function notFound(): ClientWriteResult {
  return { ok: false, errors: {}, formError: CLIENT_NOT_FOUND, notFound: true };
}

async function duplicateResult(userId: string, cuit: string): Promise<ClientWriteResult | null> {
  const existing = await prisma.client.findFirst({
    where: { userId, cuit },
    select: { name: true },
  });
  return existing ? { ok: false, errors: { cuit: duplicateCuitMessage(existing.name) } } : null;
}

/** Never log or return the error itself: Prisma errors can echo query arguments. */
async function mapWriteError(
  error: unknown,
  userId: string,
  cuit: string,
): Promise<ClientWriteResult> {
  if (uniqueViolationMentions(error, "cuit")) {
    const duplicate = await duplicateResult(userId, cuit);
    if (duplicate) return duplicate;
  }
  return { ok: false, errors: {}, formError: GENERIC_ERROR };
}

/**
 * Creates the client and its encrypted credential in ONE transaction: if the encryption or the
 * credential insert fails, the client is not created either. `clave` must be non-null (validated).
 * `key` is the already-parsed encryption key (read once per request by the caller).
 */
export async function createClientForUser(
  userId: string,
  values: ClientWriteValues & { clave: string },
  key: Buffer,
): Promise<ClientWriteResult> {
  const duplicate = await duplicateResult(userId, values.cuit);
  if (duplicate) return duplicate;

  try {
    const id = await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          userId,
          cuit: values.cuit,
          name: values.name,
          ivaCondition: values.ivaCondition,
          hasRelations: values.hasRelations === true,
        },
        select: { id: true },
      });
      await tx.arcaCredential.create({
        data: {
          clientId: client.id,
          loginCuit: values.cuit,
          passwordCiphertext: encryptSecret(values.clave, key, client.id),
        },
        select: { id: true },
      });
      return client.id;
    });
    // A new client with the check on has never been read.
    return values.hasRelations === true ? { ok: true, id, readRelations: true } : { ok: true, id };
  } catch (error) {
    return mapWriteError(error, userId, values.cuit);
  }
}

/**
 * Updates name/CUIT/IVA condition. With `key` and a non-null `values.clave` the clave is
 * re-encrypted (aad = client id) and the login state is reset; otherwise the stored ciphertext is
 * left untouched. `loginCuit` follows the CUIT. `values.active`, when given, is written in the
 * same transaction. `values.hasRelations`, when given, is the relations check. The result carries
 * `readRelations: true` when the check is on and the relations are about to need a read: it was
 * just turned on, or they were never read. A client of another user returns `notFound`.
 */
export async function updateClientForUser(
  userId: string,
  id: string,
  values: ClientWriteValues & { active?: boolean },
  key: Buffer | null,
): Promise<ClientWriteResult> {
  try {
    return await prisma.$transaction(async (tx): Promise<ClientWriteResult> => {
      const current = await tx.client.findFirst({
        where: { id, userId },
        select: { id: true, cuit: true, hasRelations: true, relationsSyncedAt: true },
      });
      if (!current) return notFound();

      if (values.cuit !== current.cuit) {
        const existing = await tx.client.findFirst({
          where: { userId, cuit: values.cuit, NOT: { id } },
          select: { name: true },
        });
        if (existing) return { ok: false, errors: { cuit: duplicateCuitMessage(existing.name) } };
      }

      await tx.client.update({
        where: { id, userId },
        data: {
          cuit: values.cuit,
          name: values.name,
          ivaCondition: values.ivaCondition,
          ...(values.active === undefined ? {} : { active: values.active }),
          ...(values.hasRelations === undefined ? {} : { hasRelations: values.hasRelations }),
        },
        select: { id: true },
      });

      if (values.clave !== null) {
        if (!key) throw new Error("Missing encryption key");
        const passwordCiphertext = encryptSecret(values.clave, key, id);
        await tx.arcaCredential.upsert({
          where: { clientId: id },
          create: { clientId: id, loginCuit: values.cuit, passwordCiphertext },
          // The saved ARCA session belonged to the old clave: drop it.
          update: {
            loginCuit: values.cuit,
            passwordCiphertext,
            lastLoginOk: null,
            lastLoginAt: null,
            sessionCiphertext: null,
            sessionSavedAt: null,
            lastLoginError: null,
          },
          select: { id: true },
        });
      } else if (values.cuit !== current.cuit) {
        await tx.arcaCredential.updateMany({
          where: { clientId: id },
          // Never reuse a session of the old CUIT for the new one.
          data: {
            loginCuit: values.cuit,
            sessionCiphertext: null,
            sessionSavedAt: null,
            lastLoginError: null,
          },
        });
      }
      const hasRelations = values.hasRelations ?? current.hasRelations;
      const needsRead =
        hasRelations && (!current.hasRelations || current.relationsSyncedAt === null);
      return needsRead ? { ok: true, id, readRelations: true } : { ok: true, id };
    });
  } catch (error) {
    return mapWriteError(error, userId, values.cuit);
  }
}

/** Activates/deactivates a client of the user. Not the user's (or missing) → `notFound`. */
export async function setClientActiveForUser(
  userId: string,
  id: string,
  active: boolean,
): Promise<ClientWriteResult> {
  try {
    const { count } = await prisma.client.updateMany({ where: { id, userId }, data: { active } });
    return count === 0 ? notFound() : { ok: true, id };
  } catch {
    return { ok: false, errors: {}, formError: GENERIC_ERROR };
  }
}
