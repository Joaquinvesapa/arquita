import type { GestionScreens } from "../types.ts";
import { datosRegistrales } from "./meta.ts";
import { DatosRegistralesSetup } from "./setup.tsx";

export const datosRegistralesScreens: GestionScreens = {
  id: datosRegistrales.id,
  launcher: (props) => <DatosRegistralesSetup {...props} />,
};
