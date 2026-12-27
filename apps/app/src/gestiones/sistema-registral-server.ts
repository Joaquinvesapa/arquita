import "server-only";
import type { ArcaOperation } from "@arquita/arca";

import { holdsService } from "@/lib/gestion-form";
import { clientsText } from "@/lib/gestion-states";

import { sistemaRegistral } from "./sistema-registral.ts";
import type { GestionServer } from "./types.ts";

/**
 * The Sistema registral operations take no params: anything beyond the operation and the
 * targets is refused.
 */
export function sistemaRegistralServer(
  operation: Pick<ArcaOperation<Record<string, never>, unknown>, "id" | "paramsSchema">,
  badPerson: string,
): GestionServer {
  return {
    id: operation.id,
    holdsService: (services) => holdsService(services, sistemaRegistral.service),
    badPerson,
    readSent: (sent) => {
      const params = operation.paramsSchema.safeParse(sent);
      return params.success ? { params: params.data } : { error: null };
    },
    describeRun: (_params, clientsCount) => ({
      gets: null,
      period: null,
      scope: `${clientsText(clientsCount)} · PDF oficial`,
      search: ["", "PDF oficial"],
    }),
  };
}
