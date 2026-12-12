import {
  CCMA_MESSAGES,
  ccmaMonthCount,
  validateCcmaPeriod,
  validateMisComprobantesPeriod,
  type CcmaPeriodIssue,
} from "@gestion-arca/arca";

/**
 * Period problems of "Nueva gestión", in Spanish, from the same rules the operation applies
 * (validateMisComprobantesPeriod). Server side only: the package index is not browser-safe,
 * so the form asks the server through an action.
 */
export function periodIssues(dateFrom: string, dateTo: string, today: string): string[] {
  if (!dateFrom || !dateTo) return ["Completá las dos fechas."];
  return validateMisComprobantesPeriod({ dateFrom, dateTo }, today).map((issue) => issue.message);
}

export interface CcmaPeriodCheck {
  issues: CcmaPeriodIssue[];
  /** Months covered, both ends included; 0 when a month is malformed. */
  months: number;
}

const CCMA_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * The CCMA launcher's live check: the operation's own rules (validateCcmaPeriod) and the
 * month count of «X meses de 48». Server side only, like periodIssues.
 */
export function ccmaPeriodCheck(
  period: { periodFrom: string; periodTo: string },
  today: string,
): CcmaPeriodCheck {
  for (const field of ["periodFrom", "periodTo"] as const) {
    if (!CCMA_MONTH.test(period[field])) {
      return { issues: [{ field, message: CCMA_MESSAGES.invalidPeriod }], months: 0 };
    }
  }
  return { issues: validateCcmaPeriod(period, today), months: ccmaMonthCount(period) };
}
