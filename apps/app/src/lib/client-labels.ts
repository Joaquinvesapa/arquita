import { CREDENTIAL_STATUS_LABELS, type CredentialStatus } from "./credential-status.ts";

/** Labels and date formats shared by the client screens (S8). */

export const IVA_CONDITION_LABELS = {
  MONOTRIBUTISTA: "Monotributista",
  RESPONSABLE_INSCRIPTO: "Responsable inscripto",
} as const;

export type IvaConditionKey = keyof typeof IVA_CONDITION_LABELS;

export const IVA_NONE_LABEL = "No aplica";

export function ivaLabel(value: IvaConditionKey | null): string {
  return value === null ? IVA_NONE_LABEL : IVA_CONDITION_LABELS[value];
}

const TIME_ZONE = "America/Argentina/Buenos_Aires";

const dateFormat = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** dd/mm/aaaa in Buenos Aires time. */
export function formatDate(date: Date): string {
  return dateFormat.format(date);
}

/** dd/mm/aaaa HH:mm (24h) in Buenos Aires time. */
export function formatDateTime(date: Date): string {
  return `${formatDate(date)} ${timeFormat.format(date)}`;
}

/** Headline of the key state card; `at` is the last login attempt, when known. */
export function keyStateTitle(status: CredentialStatus, at: Date | null): string {
  switch (status) {
    case "untested":
      return "Sin probar todavía";
    case "saved":
      return at
        ? `${CREDENTIAL_STATUS_LABELS.saved} · ARCA la aceptó el ${formatDateTime(at)}`
        : CREDENTIAL_STATUS_LABELS.saved;
    default:
      return at
        ? `${CREDENTIAL_STATUS_LABELS.rejected} el ${formatDateTime(at)}`
        : CREDENTIAL_STATUS_LABELS.rejected;
  }
}

export function keyStateDescription(status: CredentialStatus): string {
  switch (status) {
    case "untested":
      return "Probala ahora o se confirma sola en la primera gestión de este cliente.";
    case "saved":
      return "Se usa solo para entrar a ARCA en tus gestiones.";
    default:
      return "ARCA dice que el CUIT o la clave no son correctos. Cargá la clave nueva.";
  }
}
