// Rules of the "Nueva gestión" form, shared by the client component and the server action.
// No imports from @arquita/arca: a client component imports this file.
import { formatCuit } from "./cuit.ts";

export const MIS_COMPROBANTES_SERVICE = "Mis Comprobantes";

export type Kind = "emitidos" | "recibidos";

export interface FormPerson {
  /** 11 digits */
  cuit: string;
  name: string;
  /** The client's own person (vs a represented one). */
  own: boolean;
  /** Can be chosen in the launcher being shown. */
  hasService: boolean;
}

export interface FormClient {
  id: string;
  name: string;
  cuit: string;
  active: boolean;
  hasCredential: boolean;
  credentialStatus: "untested" | "saved" | "rejected";
  hasRelations: boolean;
  /** ISO date of the last relations read; null = never read. */
  relationsSyncedAt: string | null;
  persons: FormPerson[];
}

function normalizeService(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** True when `services` (as ARCA wrote them) include `wanted`, ignoring case and spacing. */
export function holdsService(services: readonly string[], wanted: string): boolean {
  return services.some((service) => normalizeService(service) === normalizeService(wanted));
}

export function holdsMisComprobantes(services: readonly string[]): boolean {
  return holdsService(services, MIS_COMPROBANTES_SERVICE);
}

/**
 * The own person first, then the represented ones: every launcher shows first the ones holding
 * Mis Comprobantes, then by name. Each launcher sets `hasService` again for its gestión.
 * Without the relations check only the own person is offered: the stored representees are
 * kept, and come back when the check is turned on again.
 */
export function buildPersons(
  client: { name: string; cuit: string; hasRelations: boolean },
  representees: readonly { cuit: string; name: string | null; services: readonly string[] }[],
): FormPerson[] {
  const represented = (client.hasRelations ? representees : [])
    .filter((r) => r.cuit !== client.cuit)
    .map((r): FormPerson => ({
      cuit: r.cuit,
      name: r.name?.trim() ? r.name : `CUIT ${formatCuit(r.cuit)}`,
      own: false,
      hasService: holdsMisComprobantes(r.services),
    }))
    .sort(
      (a, b) =>
        Number(b.hasService) - Number(a.hasService) ||
        a.name.localeCompare(b.name, "es") ||
        a.cuit.localeCompare(b.cuit),
    );
  return [{ cuit: client.cuit, name: client.name, own: true, hasService: true }, ...represented];
}

export type BlockReason = "inactive" | "no-key" | "rejected";

export const BLOCK_MESSAGES: Record<BlockReason, string> = {
  inactive: "Cliente inactivo. Activalo desde su ficha para poder elegirlo.",
  "no-key": "Todavía no tiene clave fiscal. Cargala en su ficha para poder entrar a ARCA.",
  rejected: "ARCA rechazó su clave fiscal. Cargá la clave nueva en su ficha.",
};

/** The launcher's short line under a blocked client (design/menos-texto 03-05). */
export const LAUNCHER_BLOCK_MESSAGES: Record<BlockReason, string> = {
  ...BLOCK_MESSAGES,
  "no-key": "Cargá su clave en la ficha.",
};

/** Why a client cannot be part of a gestión; null when it can run. */
export function blockReason(
  client: Pick<FormClient, "active" | "hasCredential" | "credentialStatus">,
): BlockReason | null {
  if (!client.active) return "inactive";
  if (!client.hasCredential) return "no-key";
  if (client.credentialStatus === "rejected") return "rejected";
  return null;
}

/** Chosen persons per client id (CUITs, 11 digits). */
export type Selection = Record<string, string[]>;

export function setClientSelected(
  selection: Selection,
  client: FormClient,
  on: boolean,
): Selection {
  const { [client.id]: _removed, ...rest } = selection;
  if (!on || blockReason(client) !== null) return rest;
  return { ...rest, [client.id]: [client.cuit] };
}

export function setPersonSelected(
  selection: Selection,
  client: FormClient,
  cuit: string,
  on: boolean,
): Selection {
  const person = client.persons.find((p) => p.cuit === cuit);
  if (!person?.hasService || blockReason(client) !== null) return selection;
  const current = selection[client.id] ?? [];
  const next = on ? [...new Set([...current, cuit])] : current.filter((c) => c !== cuit);
  const { [client.id]: _removed, ...rest } = selection;
  return next.length > 0 ? { ...rest, [client.id]: next } : rest;
}

/** Every client that can run is selected; the persons already chosen are kept. */
export function selectAllRunnable(selection: Selection, clients: readonly FormClient[]): Selection {
  const next: Selection = { ...selection };
  for (const client of clients) {
    if (blockReason(client) === null && !next[client.id]) next[client.id] = [client.cuit];
  }
  return next;
}

export function summarizeSelection(selection: Selection): { clients: number; persons: number } {
  const lists = Object.values(selection);
  return { clients: lists.length, persons: lists.reduce((sum, list) => sum + list.length, 0) };
}

export interface EstimateInput {
  clients: number;
  persons: number;
  /** 1 (emitidos or recibidos) or 2 (ambos). */
  kinds: number;
}

/** How long a run takes, in seconds; null when no client was chosen. */
export type Estimate = { low: number; high: number } | null;

/**
 * The formula every gestión uses, provisional until it is measured: 45-120 s between clients
 * plus what each person takes.
 */
export function estimateRun(
  { clients, persons }: Pick<EstimateInput, "clients" | "persons">,
  perPerson: { low: number; high: number },
): Estimate {
  if (clients < 1) return null;
  return {
    low: (clients - 1) * 45 + persons * perPerson.low,
    high: (clients - 1) * 120 + persons * perPerson.high,
  };
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours} h ${String(rest).padStart(2, "0")} min` : `${hours} h`;
}

export function formatEstimate(
  estimate: { low: number; high: number },
  input: EstimateInput,
): string {
  if (input.clients === 1 && input.persons === 1 && input.kinds === 1) return "menos de 1 minuto";
  const [low, high] = [formatDuration(estimate.low), formatDuration(estimate.high)];
  return low === high ? low : `${low} a ${high}`;
}
