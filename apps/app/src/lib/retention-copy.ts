import {
  CCMA_OPERATION_ID,
  CONSTANCIA_OPERATION_ID,
  DATOS_REGISTRALES_OPERATION_ID,
} from "./gestion-states.ts";

/**
 * Copy for files removed by the retention cleanup, as approved in
 * design/constancia-inscripcion/ (artboard 02 «Archivos eliminados» and artboard 03).
 * Retention rules: packages/arca/src/retention.ts and docs/deploy.md.
 */

/** Shown in the files column of a job whose files were deleted. */
export const FILES_DELETED_LABEL = "Archivos eliminados";

/** Client view: a person's latest constancia whose PDF was deleted. */
export const EXPIRED_PDF_NOTE = "El PDF ya se eliminó.";

/** Client view hint under the persons list. */
export const CONSTANCIA_RETENTION_HINT =
  "Guardamos los PDF hasta 90 días después de su vencimiento; después se eliminan, pero la vigencia queda registrada y podés pedir una nueva. Acá ves la última constancia de cada persona. Las anteriores siguen en el detalle de la gestión donde se descargaron.";

export interface FilesDeletedCallout {
  title: string;
  body: string;
  link: { label: string; href: string };
}

/** Run-level callout of a gestión that has jobs with deleted files. */
export function filesDeletedCallout(operationId: string): FilesDeletedCallout {
  if (operationId === CONSTANCIA_OPERATION_ID) {
    return {
      title: "Los PDF de esta gestión ya se eliminaron",
      body: "Guardamos cada constancia hasta 90 días después de su vencimiento y después la borramos. Los trabajos y sus estados quedan acá. Si necesitás una constancia, pedila de nuevo desde la ficha del cliente.",
      link: { label: "Ir a Clientes", href: "/clientes" },
    };
  }
  if (operationId === DATOS_REGISTRALES_OPERATION_ID) {
    return {
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Guardamos cada PDF de Datos registrales 183 días desde que se bajó y después lo borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    };
  }
  if (operationId === CCMA_OPERATION_ID) {
    return {
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Guardamos cada Excel y PDF del CCMA 183 días desde que se bajó y después lo borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    };
  }
  return {
    title: "Los archivos de esta gestión ya se eliminaron",
    body: "Guardamos los archivos de Mis Comprobantes 6 meses desde que se bajaron y después los borramos. Los trabajos y sus estados quedan acá. Si los necesitás, volvé a lanzar la gestión desde Gestiones.",
    link: { label: "Ir a Gestiones", href: "/gestiones" },
  };
}
