import { estimateRun } from "@/lib/gestion-form";

import { sistemaRegistral } from "../sistema-registral.ts";
import type { GestionMeta } from "../types.ts";

export const CONSTANCIA_OPERATION_ID = "constancia-inscripcion";

export const constanciaInscripcion: GestionMeta = {
  ...sistemaRegistral,
  id: CONSTANCIA_OPERATION_ID,
  title: "Constancia de inscripción",
  subtitle: "Un PDF por persona. Monotributistas: también la de Opción.",
  // design/constancia-inscripcion/, artboard 02 «Archivos eliminados».
  filesDeleted: {
    title: "Los PDF de esta gestión ya se eliminaron",
    someTitle: "Algunos PDF de esta gestión ya se eliminaron",
    body: "Pedí una nueva desde la ficha del cliente.",
    link: { label: "Ir a Clientes", href: "/clientes" },
  },
  // design/constancia-inscripcion/01: 20-60 s per person, doubled at most for the second PDF of
  // a monotributista.
  estimate: (input) => estimateRun(input, { low: 20, high: 60 * 2 }),
};
