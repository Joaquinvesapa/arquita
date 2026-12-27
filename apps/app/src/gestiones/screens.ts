// Only server pages import this list: a gestión may read @arquita/arca to build its screens.
import { ccmaScreens } from "./ccma/screens.tsx";
import { constanciaScreens } from "./constancia-inscripcion/screens.ts";
import { datosRegistralesScreens } from "./datos-registrales/screens.ts";
import { misComprobantesScreens } from "./mis-comprobantes/screens.ts";
import type { GestionScreens } from "./types.ts";

/**
 * The screens of every gestión the accountant can launch. Add new ones here.
 */
export const gestionScreens: readonly GestionScreens[] = [
  misComprobantesScreens,
  constanciaScreens,
  datosRegistralesScreens,
  ccmaScreens,
];
