import "server-only";
import {
  DATOS_REGISTRALES_PDF_KIND,
  datosRegistrales,
} from "@arquita/arca/operations/datos-registrales";

import type { GestionJobFile, GestionJobView } from "@/lib/gestiones";

import { sistemaRegistralServer } from "../sistema-registral-server.ts";

export const datosRegistralesServer = sistemaRegistralServer(
  datosRegistrales,
  "Alguna de las personas elegidas no se puede usar para Datos registrales.",
);

/** The PDF of a finished job; null when there is none, or retention deleted it. */
export function readReport(job: GestionJobView): GestionJobFile | null {
  if (job.phase !== "done") return null;
  return job.files.find((file) => file.kind === DATOS_REGISTRALES_PDF_KIND) ?? null;
}
