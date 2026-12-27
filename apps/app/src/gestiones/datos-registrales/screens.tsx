import type { GestionScreens } from "../types.ts";
import { datosRegistrales } from "./meta.ts";
import { DatosRegistralesResults } from "./results.tsx";
import { DatosRegistralesSetup } from "./setup.tsx";

export const datosRegistralesScreens: GestionScreens = {
  id: datosRegistrales.id,
  launcher: (props) => <DatosRegistralesSetup {...props} />,
  results: (props) => <DatosRegistralesResults {...props} />,
};
