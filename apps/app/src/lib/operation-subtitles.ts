// Client-safe: imported by the launcher (a client component), so it must not import
// @arquita/arca or anything that reaches server-only code.
/** One line under the launcher title (/servicios/[slug]); the catalog keeps `description`. */
const OPERATION_SUBTITLES: Record<string, string> = {
  "constancia-inscripcion": "Un PDF por persona. Monotributistas: también la de Opción.",
  "mis-comprobantes": "Comprobantes de un período, en CSV y Excel.",
  "datos-registrales": "Un PDF por persona · se guarda 183 días.",
  ccma: "Cuenta corriente de monotributistas y autónomos.",
};

/** The launcher subtitle of an operation; falls back to its description. */
export function operationSubtitle(id: string, description: string): string {
  return OPERATION_SUBTITLES[id] ?? description;
}
