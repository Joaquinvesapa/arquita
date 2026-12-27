// Vigencia of a person's constancia and the Monotributista marking (design/constancia-inscripcion).
// No imports from @arquita/arca: client components use it.
import { isoToDisplay } from "@/lib/gestion-states";

/** "Vence pronto": this many days or fewer before the vigencia ends (S7). */
export const CONSTANCIA_SOON_DAYS = 7;

export type ConstanciaStatus = "never" | "expired" | "soon" | "ok";

export interface PersonConstancia {
  status: ConstanciaStatus;
  /** ISO date the latest constancia is valid until; null when there is none. */
  validUntil: string | null;
  /** Days from today to validUntil (negative once expired); null when there is none. */
  daysLeft: number | null;
}

const dayNumber = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/**
 * Status of a person's latest Inscripción from its `validUntil` and today's date in Buenos
 * Aires (both ISO). Valid through the whole validUntil day; "soon" from 7 days before it.
 */
export function constanciaStatus(validUntil: string | null, today: string): PersonConstancia {
  if (validUntil === null) return { status: "never", validUntil: null, daysLeft: null };
  const daysLeft = dayNumber(validUntil) - dayNumber(today);
  const status: ConstanciaStatus =
    daysLeft < 0 ? "expired" : daysLeft <= CONSTANCIA_SOON_DAYS ? "soon" : "ok";
  return { status, validUntil, daysLeft };
}

/**
 * Informative notice when the client's marking differs from what ARCA showed. Only the
 * client's own person can be marked (`ivaCondition`); represented persons never warn.
 */
export function constanciaMismatch(input: {
  own: boolean;
  marked: boolean;
  arca: boolean;
}): "unmarked" | "marked" | null {
  if (!input.own || input.marked === input.arca) return null;
  return input.arca ? "unmarked" : "marked";
}

export const CONSTANCIA_STATUS_LABELS: Record<ConstanciaStatus, string> = {
  never: "Nunca descargada",
  expired: "Vencida",
  soon: "Vence pronto",
  ok: "Vigente",
};

const SEVERITY: Record<ConstanciaStatus, number> = { never: 4, expired: 3, soon: 2, ok: 1 };

/** The worst of several persons' constancias (a client's status is its worst person); null when none. */
export function worstConstancia(list: readonly PersonConstancia[]): PersonConstancia | null {
  let worst: PersonConstancia | null = null;
  for (const item of list) {
    if (!worst || SEVERITY[item.status] > SEVERITY[worst.status]) worst = item;
  }
  return worst;
}

/** The small line under the status badge: when it expires, or expired. */
export function constanciaNote(constancia: PersonConstancia): string {
  const { status, validUntil, daysLeft } = constancia;
  if (validUntil === null || daysLeft === null) return "";
  const date = isoToDisplay(validUntil);
  switch (status) {
    case "never":
      return "";
    case "expired":
      return `Venció el ${date}`;
    case "soon":
      return `Vigente hasta el ${date} (${daysLeft === 0 ? "hoy" : `${daysLeft} ${daysLeft === 1 ? "día" : "días"}`})`;
    case "ok":
      return `Hasta el ${date}`;
  }
}
