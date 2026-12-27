import { misComprobantes } from "../gestiones/mis-comprobantes/meta.ts";
import { formatDateTime } from "./client-labels.ts";
import type { ActiveCheck, PhaseState } from "./credential-check.ts";

// No imports from @arquita/arca here: client components import this file, and the
// package index pulls Node-only modules into the browser bundle.

/**
 * What the "Personas que representa" section shows (design/mis-comprobantes/04, ficha):
 * `off` Sin tilde, `never` Sin leer, `syncing` Leyendo, `synced` Leída, `failed` Falló,
 * `empty` Sin relaciones en ARCA, `bad` Clave rechazada.
 */
export type RelationsView = "off" | "never" | "syncing" | "synced" | "failed" | "empty" | "bad";

/** A queued or running sync-relations job; same shape as an active "Probar clave" check. */
export type ActiveSync = ActiveCheck;

export interface RelationsPerson {
  /** 11 digits, no dashes. */
  cuit: string;
  name: string | null;
  /** ARCA service names delegated to the client for this person. */
  services: string[];
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

export function hasMisComprobantes(services: readonly string[]): boolean {
  const wanted = normalize(misComprobantes.service);
  return services.some((service) => normalize(service) === wanted);
}

/**
 * The represented persons other than the client itself (ARCA may list the own CUIT; it is shown
 * apart as "Titular"), by name with nameless ones last.
 */
export function otherPeople(
  clientCuit: string,
  representees: readonly RelationsPerson[],
): RelationsPerson[] {
  return representees
    .filter((person) => person.cuit !== clientCuit)
    .toSorted((a, b) => {
      if (a.name === null && b.name !== null) return 1;
      if (a.name !== null && b.name === null) return -1;
      const byName = (a.name ?? "").localeCompare(b.name ?? "", "es");
      return byName !== 0 ? byName : a.cuit.localeCompare(b.cuit);
    });
}

export function relationsView(input: {
  hasRelations: boolean;
  syncedAt: Date | null;
  syncError: string | null;
  /** Count of represented persons other than the client itself. */
  others: number;
  credentialRejected: boolean;
  activeSync: ActiveSync | null;
}): RelationsView {
  if (!input.hasRelations) return "off";
  if (input.activeSync) return "syncing";
  if (input.credentialRejected) return "bad";
  if (input.syncError) return "failed";
  if (!input.syncedAt) return "never";
  return input.others > 0 ? "synced" : "empty";
}

/** True while the worker has the job: the page keeps refreshing. */
export function isRelationsActive(view: RelationsView): boolean {
  return view === "syncing";
}

/** The running phase: 1 En espera, 2 Ingresando a ARCA, 3 Leyendo relaciones. */
export function syncPhase(active: ActiveSync | null): 1 | 2 | 3 {
  if (!active || active.status === "QUEUED") return 1;
  if (active.step === "LOGIN") return 2;
  if (active.step === "OPERATION") return 3;
  return 1;
}

/** The four phases "En espera", "Ingresando a ARCA", "Leyendo relaciones", "Resultado". */
export function relationsPhases(
  view: RelationsView,
  active: ActiveSync | null,
): [PhaseState, PhaseState, PhaseState, PhaseState] {
  if (view === "failed") return ["done", "done", "bad", "todo"];
  if (view !== "syncing") return ["todo", "todo", "todo", "todo"];
  const phase = syncPhase(active);
  const state = (n: number): PhaseState => (n < phase ? "done" : n === phase ? "now" : "todo");
  return [state(1), state(2), state(3), "todo"];
}

const KEPT = "No cambiamos nada de lo guardado.";

/** Spanish message for the ArcaErrorCode stored in `relationsSyncError`. */
export function relationsErrorMessage(code: string | null): string {
  switch (code) {
    case "INVALID_CREDENTIALS":
      return `ARCA rechazó la clave fiscal. ${KEPT} Cargá la clave nueva y probá de nuevo.`;
    case "CAPTCHA_REQUIRED":
      return `ARCA pidió un captcha. ${KEPT} Ingresá a ARCA desde tu navegador con este CUIT y después volvé a intentar.`;
    case "OTP_REQUIRED":
      return `ARCA pidió el token de seguridad. ${KEPT} Ingresá a ARCA desde tu navegador con este CUIT y después volvé a intentar.`;
    case "ACCOUNT_LOCKED":
      return `ARCA bloqueó el ingreso o pidió una verificación manual. ${KEPT} Resolvelo en ARCA y después volvé a intentar.`;
    case "ARCA_UNAVAILABLE":
      return `ARCA no respondió al abrir el Administrador de Relaciones. ${KEPT} Probá de nuevo en unos minutos.`;
    case "UNEXPECTED_PAGE":
      return `ARCA mostró una pantalla inesperada en el Administrador de Relaciones. ${KEPT} Probá de nuevo más tarde.`;
    case "SERVICE_NOT_ENABLED":
      return `El cliente tiene que habilitar el servicio "Administrador de Relaciones de Clave Fiscal" en ARCA para que podamos leer sus relaciones. ${KEPT}`;
    default:
      return `No pudimos completar la lectura. ${KEPT} Probá de nuevo en unos minutos.`;
  }
}

/** dd/mm/aaaa · HH:mm in Buenos Aires time. */
export function formatSyncDate(date: Date): string {
  return formatDateTime(date).replace(" ", " · ");
}

/** The help line under the section title. */
export function relationsMeta(view: RelationsView, syncedAt: Date | null): string {
  switch (view) {
    case "off":
      return "";
    case "never":
    case "bad":
      return "Todavía no se leyeron.";
    case "syncing":
      return syncedAt
        ? "Mostramos lo último que leímos hasta que termine."
        : "Todavía no se leyeron.";
    case "failed":
      return syncedAt ? "Se conserva la última lectura correcta." : "Todavía no se leyeron.";
    case "synced":
      return `Leídas de ARCA el ${syncedAt ? formatSyncDate(syncedAt) : ""}. Solo lectura: no cambiamos nada en ARCA.`;
    case "empty":
      return `Leídas de ARCA el ${syncedAt ? formatSyncDate(syncedAt) : ""}.`;
  }
}

export function relationsActionLabel(view: RelationsView): string {
  switch (view) {
    case "syncing":
      return "Leyendo…";
    case "never":
      return "Leer relaciones de ARCA";
    case "failed":
      return "Reintentar";
    default:
      return "Actualizar relaciones";
  }
}
