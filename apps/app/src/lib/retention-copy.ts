import { gestionMeta } from "../gestiones/metas.ts";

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
export function filesDeletedCallout(operationId: string, onlySome = false): FilesDeletedCallout {
  const { someTitle, title, ...callout } = gestionMeta(operationId).filesDeleted;
  return { ...callout, title: onlySome ? someTitle : title };
}

// CI timing test, not to be merged.
