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
    persons: [
      {
        cuit: "30714829104",
        name: "Alimentos del Sur S.A.",
        own: true,
        hasService: true,
        registral: true,
        ccma: true,
        monotributista: false,
        monotributistaWhy: null,
        constancia: { status: "never", validUntil: null, daysLeft: null },
      },
    ],
    ...over,
  };
}
