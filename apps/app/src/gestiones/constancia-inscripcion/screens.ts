import type { GestionScreens } from "../types.ts";
import { constanciaInscripcion } from "./meta.ts";
import { ConstanciaSetup } from "./setup.tsx";

export const constanciaScreens: GestionScreens = {
  id: constanciaInscripcion.id,
  Launcher: ConstanciaSetup,
};
