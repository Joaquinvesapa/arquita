import { estimateRun } from "@/lib/gestion-form";

import { sistemaRegistral } from "../sistema-registral.ts";
import type { GestionMeta } from "../types.ts";

export const DATOS_REGISTRALES_OPERATION_ID = "datos-registrales";

export const datosRegistrales: GestionMeta = {
  ...sistemaRegistral,
  id: DATOS_REGISTRALES_OPERATION_ID,
  title: "Datos registrales",
  subtitle: "Un PDF por persona · se guarda 183 días.",
  filesDeleted: {
    title: "Los archivos de esta gestión ya se eliminaron",
    someTitle: "Algunos archivos de esta gestión ya se eliminaron",
    body: "Volvé a lanzar la gestión desde Servicios.",
    link: { label: "Ir a Servicios", href: "/servicios" },
  },
  // design/datos-registrales/01: one PDF per person.
  estimate: (input) => estimateRun(input, { low: 20, high: 60 }),
};
