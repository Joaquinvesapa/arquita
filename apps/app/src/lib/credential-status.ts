/** State of the stored clave fiscal, derived from `arca_credential.lastLoginOk`. */
export type CredentialStatus = "untested" | "saved" | "rejected";

export const CREDENTIAL_STATUS_LABELS: Record<CredentialStatus, string> = {
  untested: "Sin probar",
  saved: "Confirmada",
  rejected: "Rechazada por ARCA",
};

/** null/undefined = never tried, true = last login worked, false = ARCA rejected it. */
export function credentialStatus(lastLoginOk: boolean | null | undefined): CredentialStatus {
  if (lastLoginOk === true) return "saved";
  if (lastLoginOk === false) return "rejected";
  return "untested";
}
