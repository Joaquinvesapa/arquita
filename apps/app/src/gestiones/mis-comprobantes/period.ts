import { validateMisComprobantesPeriod } from "@arquita/arca/operations/mis-comprobantes";

/**
 * Period problems of "Nueva gestión", in Spanish, from the same rules the operation applies
 * (validateMisComprobantesPeriod). Server side only: the package index is not browser-safe,
 * so the form asks the server through an action.
 */
export function periodIssues(dateFrom: string, dateTo: string, today: string): string[] {
  if (!dateFrom || !dateTo) return ["Completá las dos fechas."];
  return validateMisComprobantesPeriod({ dateFrom, dateTo }, today).map((issue) => issue.message);
}
