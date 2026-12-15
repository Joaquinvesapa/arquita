import {
  CCMA_OPERATION_ID,
  CONSTANCIA_OPERATION_ID,
  DATOS_REGISTRALES_OPERATION_ID,
} from "./gestion-states.ts";

/**
 * Copy for files removed by the retention cleanup, as approved in
 * design/constancia-inscripcion/ (artboard 02 «Archivos eliminados» and artboard 03).
 * Bodies are one line (docs/design-system.md#ui-copy-less-text, design/menos-texto 11).
 * Retention rules: packages/arca/src/retention.ts and docs/deploy.md.
 */

/** Shown in the files column of a job whose files were deleted. */
export const FILES_DELETED_LABEL = "Archivos eliminados";

/** Client view: a person's latest constancia whose PDF was deleted. */
export const EXPIRED_PDF_NOTE = "El PDF ya se eliminó.";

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
      body: "Pedí una nueva desde la ficha del cliente.",
      link: { label: "Ir a Clientes", href: "/clientes" },
    };
  }
  if (operationId === DATOS_REGISTRALES_OPERATION_ID) {
    return {
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    };
  }
  if (operationId === CCMA_OPERATION_ID) {
    return {
      title: "Los archivos de esta gestión ya se eliminaron",
      body: "Volvé a lanzar la gestión desde Servicios.",
      link: { label: "Ir a Servicios", href: "/servicios" },
    };
  }
  return {
    title: "Los archivos de esta gestión ya se eliminaron",
    body: "Volvé a lanzar la gestión desde Gestiones.",
    link: { label: "Ir a Gestiones", href: "/gestiones" },
  };
}
