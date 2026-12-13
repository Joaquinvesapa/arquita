import { keyStateDescription, keyStateTitle } from "./client-labels.ts";

// No imports from @gestion-arca/arca here: a client component imports this file, and the
// package index pulls Node-only modules into the browser bundle.

/**
 * What the client's clave fiscal card shows (design/prueba-clave-fiscal/04): the state of a
 * running "Probar clave" check, or else what the last login said about the clave.
 */
export type CheckView =
  | "untested"
  | "queued"
  | "login"
  | "retrying"
  | "confirmed"
  | "rejected"
  | "human"
  | "failed";

export interface CheckCredential {
  lastLoginOk: boolean | null;
  lastLoginAt: Date | null;
  lastLoginError: string | null;
}

export interface ActiveCheck {
  status: "QUEUED" | "RUNNING";
  step: "WAITING" | "LOGIN" | "OPERATION" | null;
  attempts: number;
  /** Requeued because the worker restarted, not because ARCA failed. */
  interrupted: boolean;
}

/** ARCA stop signals: a person has to log in by hand before trying again. */
const NEEDS_HUMAN: ReadonlySet<string> = new Set([
  "CAPTCHA_REQUIRED",
  "OTP_REQUIRED",
  "ACCOUNT_LOCKED",
]);

export function credentialCheckView(input: {
  credential: CheckCredential | null;
  activeCheck: ActiveCheck | null;
}): CheckView {
  const { credential, activeCheck } = input;
  if (activeCheck) {
    if (activeCheck.status === "QUEUED") {
      // A requeue after a worker restart says nothing about ARCA: it is just waiting.
      const arcaFailed = activeCheck.attempts > 0 && !activeCheck.interrupted;
      return arcaFailed ? "retrying" : "queued";
    }
    return activeCheck.step === "LOGIN" || activeCheck.step === "OPERATION" ? "login" : "queued";
  }
  if (!credential) return "untested";
  // The worker clears lastLoginError on every successful login, so when set it is newer.
  if (credential.lastLoginError)
    return NEEDS_HUMAN.has(credential.lastLoginError) ? "human" : "failed";
  if (credential.lastLoginOk === true) return "confirmed";
  if (credential.lastLoginOk === false) return "rejected";
  return "untested";
}

/** True while the worker has the check: the page keeps refreshing. */
export function isCheckActive(view: CheckView): boolean {
  return view === "queued" || view === "login" || view === "retrying";
}

export function credentialCheckCopy(
  view: CheckView,
  lastLoginAt: Date | null,
): { title: string; description: string } {
  switch (view) {
    case "untested":
      return {
        title: keyStateTitle("untested", null),
        description: keyStateDescription("untested"),
      };
    case "confirmed":
      return {
        title: keyStateTitle("saved", lastLoginAt),
        description: keyStateDescription("saved"),
      };
    case "rejected":
      return {
        title: keyStateTitle("rejected", lastLoginAt),
        description: keyStateDescription("rejected"),
      };
    case "queued":
      return {
        title: "Probando la clave… en espera",
        description:
          "Esperamos unos segundos entre ingresos para que ARCA no nos tome como un robot. Puede tardar hasta 2 minutos.",
      };
    case "login":
      return {
        title: "Probando la clave… ingresando a ARCA",
        description: "Estamos entrando a ARCA con el CUIT y la clave guardados.",
      };
    case "retrying":
      return {
        title: "ARCA no está respondiendo",
        description: "No pudimos confirmar la clave. Lo reintentamos solos en unos minutos.",
      };
    case "human":
      return {
        title: "ARCA pidió una verificación manual",
        description:
          "Pidió un captcha o el token de seguridad. Ingresá a ARCA desde tu navegador con este CUIT y después volvé a probar.",
      };
    case "failed":
      return {
        title: "No pudimos confirmar la clave",
        description:
          "ARCA no respondió o mostró una pantalla inesperada. Probá de nuevo más tarde.",
      };
  }
}

export type PhaseState = "todo" | "now" | "done" | "bad";

/** The three phases "En espera", "Ingresando a ARCA", "Resultado". */
export function checkPhases(view: CheckView): [PhaseState, PhaseState, PhaseState] {
  switch (view) {
    case "queued":
      return ["now", "todo", "todo"];
    case "login":
      return ["done", "now", "todo"];
    case "confirmed":
      return ["done", "done", "done"];
    case "rejected":
      return ["done", "done", "bad"];
    case "human":
    case "retrying":
    case "failed":
      return ["done", "bad", "todo"];
    case "untested":
      return ["todo", "todo", "todo"];
  }
}
