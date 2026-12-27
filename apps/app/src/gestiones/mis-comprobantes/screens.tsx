import type { GestionScreens } from "../types.ts";
import { misComprobantes } from "./meta.ts";
import { MisComprobantesSetup } from "./setup.tsx";

export const misComprobantesScreens: GestionScreens = {
  id: misComprobantes.id,
  launcher: (props) => <MisComprobantesSetup {...props} />,
};
