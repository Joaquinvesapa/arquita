import type { GestionScreens } from "../types.ts";
import { loadLauncherFacts } from "./launcher-facts.ts";
import { constanciaInscripcion } from "./meta.ts";
import { constanciaResults } from "./results.tsx";
import { ConstanciaSetup } from "./setup.tsx";

export const constanciaScreens: GestionScreens = {
  id: constanciaInscripcion.id,
  launcher: async (props) => (
    <ConstanciaSetup {...props} facts={await loadLauncherFacts(props.clients, props.today)} />
  ),
  results: constanciaResults,
};
