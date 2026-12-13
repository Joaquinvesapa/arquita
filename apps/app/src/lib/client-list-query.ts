import type { IvaConditionKey } from "./client-labels.ts";
import type { ClientStatusFilter } from "./clients.ts";

/** URL <-> filters of `/clientes`. The URL is the single source of state (shareable, back works). */

export interface ClientListQuery {
  search: string;
  status: ClientStatusFilter;
  /** "NONE" = clients without condición IVA ("No aplica"). */
  ivaCondition: IvaConditionKey | "NONE" | null;
}

export const DEFAULT_STATUS: ClientStatusFilter = "active";

const STATUS_PARAM: Record<ClientStatusFilter, string> = {
  active: "activos",
  inactive: "inactivos",
  all: "todos",
};
const IVA_PARAM: Record<IvaConditionKey | "NONE", string> = {
  NONE: "no-aplica",
  MONOTRIBUTISTA: "monotributista",
  RESPONSABLE_INSCRIPTO: "responsable-inscripto",
};

const STATUSES: readonly ClientStatusFilter[] = ["active", "inactive", "all"];
const IVA_CONDITIONS: readonly (IvaConditionKey | "NONE")[] = [
  "NONE",
  "MONOTRIBUTISTA",
  "RESPONSABLE_INSCRIPTO",
];

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseClientListQuery(params: RawParams): ClientListQuery {
  const status = first(params.estado);
  const iva = first(params.iva);
  return {
    search: first(params.q).trim(),
    status: STATUSES.find((key) => STATUS_PARAM[key] === status) ?? DEFAULT_STATUS,
    ivaCondition: IVA_CONDITIONS.find((key) => IVA_PARAM[key] === iva) ?? null,
  };
}

/** Query string without `?`; defaults are omitted. */
export function serializeClientListQuery(query: ClientListQuery): string {
  const params = new URLSearchParams();
  if (query.search.trim()) params.set("q", query.search.trim());
  if (query.status !== DEFAULT_STATUS) params.set("estado", STATUS_PARAM[query.status]);
  if (query.ivaCondition) params.set("iva", IVA_PARAM[query.ivaCondition]);
  return params.toString();
}

export function hasActiveFilters(query: ClientListQuery): boolean {
  return query.search !== "" || query.status !== DEFAULT_STATUS || query.ivaCondition !== null;
}

/** "Limpiar búsqueda y filtros": show everything, without search. */
export function clearedQuery(): ClientListQuery {
  return { search: "", status: "all", ivaCondition: null };
}

/** Text for the no-results state: «Pana», responsables inscriptos, inactivos. */
export function describeQuery(query: ClientListQuery): string {
  const parts: string[] = [];
  if (query.search) parts.push(`«${query.search}»`);
  if (query.ivaCondition) {
    parts.push(
      query.ivaCondition === "NONE"
        ? "sin condición IVA"
        : query.ivaCondition === "MONOTRIBUTISTA"
          ? "monotributistas"
          : "responsables inscriptos",
    );
  }
  if (query.status !== "all") parts.push(query.status === "active" ? "activos" : "inactivos");
  return parts.join(", ");
}
