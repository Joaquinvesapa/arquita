import { gestionMetas } from "@/gestiones/metas";
import type { LauncherClient } from "@/lib/gestion-states";

/** An invented client that can run every gestión. */
export function makeClient(over: Partial<LauncherClient> = {}): LauncherClient {
  return {
    id: "c1",
    name: "Alimentos del Sur S.A.",
    cuit: "30714829104",
    active: true,
    hasCredential: true,
    credentialStatus: "saved",
    hasRelations: false,
    relationsSyncedAt: null,
    ivaCondition: null,
    persons: [
      {
        cuit: "30714829104",
        name: "Alimentos del Sur S.A.",
        own: true,
        hasService: true,
        gestiones: gestionMetas.map((meta) => meta.id),
      },
    ],
    ...over,
  };
}
