import { SYNC_RELATIONS_OPERATION } from "@gestion-arca/arca";
import type { Prisma } from "@gestion-arca/db";

export { SYNC_RELATIONS_OPERATION };
import { z } from "zod";

const resultSchema = z.object({
  loginCuit: z.string(),
  representees: z.array(
    z.object({
      cuit: z.string().regex(/^\d{11}$/),
      name: z.string().nullable(),
      services: z.array(z.string()),
    }),
  ),
});

export interface RelationsSyncPlan {
  upserts: Prisma.ClientRepresenteeUpsertArgs[];
  /** Representees of the client that ARCA no longer lists. */
  deleteWhere: Prisma.ClientRepresenteeWhereInput;
  clientUpdate: Prisma.ClientUpdateInput;
}

/** What to write when a sync-relations job succeeds. Throws on a malformed result. */
export function planRelationsSync(clientId: string, result: unknown, now: Date): RelationsSyncPlan {
  const { representees } = resultSchema.parse(result);
  return {
    upserts: representees.map((r) => ({
      where: { clientId_cuit: { clientId, cuit: r.cuit } },
      create: { clientId, cuit: r.cuit, name: r.name, services: r.services },
      // A name ARCA did not give this time never erases one already known.
      update: r.name === null ? { services: r.services } : { name: r.name, services: r.services },
    })),
    deleteWhere: { clientId, cuit: { notIn: representees.map((r) => r.cuit) } },
    clientUpdate: { relationsSyncedAt: now, relationsSyncError: null },
  };
}

/** What to write when a sync-relations job fails for good: the last good read stays. */
export function planRelationsFailure(code: string | undefined): Prisma.ClientUpdateInput {
  return { relationsSyncError: code ?? "INTERNAL" };
}
