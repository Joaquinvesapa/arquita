import "server-only";
import { ccmaServer } from "./ccma/server.ts";
import { constanciaServer } from "./constancia-inscripcion/server.ts";
import { datosRegistralesServer } from "./datos-registrales/server.ts";
import { misComprobantesServer } from "./mis-comprobantes/server.ts";
import type { GestionServer } from "./types.ts";

/**
 * What every gestión decides on the server. Add new ones here.
 */
export const gestionServers: readonly GestionServer[] = [
  misComprobantesServer,
  constanciaServer,
  datosRegistralesServer,
  ccmaServer,
];

export function gestionServer(id: string): GestionServer | undefined {
  return gestionServers.find((gestion) => gestion.id === id);
}
