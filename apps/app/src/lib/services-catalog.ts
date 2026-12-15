// Pure catalog metadata, client readiness counting, and pin-partition rules for /servicios.
// Keep free of @gestion-arca/arca imports so client components can import it safely.
import { blockReason } from "./gestion-form.ts";
import {
  CCMA_OPERATION_ID,
  CONSTANCIA_OPERATION_ID,
  DATOS_REGISTRALES_OPERATION_ID,
  isRegistralOperation,
  operationTitle,
  type LauncherClient,
} from "./gestion-states.ts";

export type ServiceIconName = "sheet" | "file" | "grid";

export interface PublicOperationSummary {
  id: string;
  label: string;
  description: string;
}

export interface ServiceCatalogItem {
  id: string;
  title: string;
  description: string;
  eyebrow: string;
  category: string;
  output: string;
  icon: ServiceIconName;
  readyClients: number;
}

interface ServiceMeta {
  title?: string;
  eyebrow: string;
  category: string;
  output: string;
  icon: ServiceIconName;
}

const SERVICE_META: Record<string, ServiceMeta> = {
  "mis-comprobantes": {
    title: "Mis Comprobantes",
    eyebrow: "Mis Comprobantes",
    category: "Comprobantes",
    output: "CSV y Excel",
    icon: "sheet",
  },
  [CONSTANCIA_OPERATION_ID]: {
    title: "Constancia de inscripción",
    eyebrow: "Sistema registral",
    category: "Padrón",
    output: "PDF oficial",
    icon: "file",
  },
  [DATOS_REGISTRALES_OPERATION_ID]: {
    title: "Datos registrales",
    eyebrow: "Sistema registral",
    category: "Padrón",
    output: "PDF oficial",
    icon: "file",
  },
  [CCMA_OPERATION_ID]: {
    title: "CCMA",
    eyebrow: "Cuenta corriente",
    category: "Cuenta corriente",
    output: "Excel y PDF de ARCA",
    icon: "sheet",
  },
};

const DEFAULT_META: ServiceMeta = {
  eyebrow: "Servicio ARCA",
  category: "Otros",
  output: "Archivos de ARCA",
  icon: "grid",
};

/** Metadata for a public operation, with safe defaults for future operations. */
export function serviceMetaFor(operationId: string): ServiceMeta {
  return SERVICE_META[operationId] ?? DEFAULT_META;
}

/** Concise service name for /servicios cards and headers. */
export function serviceDisplayTitle(operationId: string, label: string): string {
  return SERVICE_META[operationId]?.title ?? operationTitle(operationId, label);
}

function isRunnableForOperation(client: LauncherClient, operationId: string): boolean {
  if (blockReason(client) !== null) return false;
  if (isRegistralOperation(operationId)) {
    return client.persons.some((person) => person.registral);
  }
  if (operationId === CCMA_OPERATION_ID) {
    return client.persons.some((person) => person.ccma);
  }
  if (operationId === "mis-comprobantes") {
    return client.persons.some((person) => person.hasService);
  }
  return client.persons.length > 0;
}

/** Builds the /servicios catalog from the registered public operations and the user's clients. */
export function buildServiceCatalog(
  operations: readonly PublicOperationSummary[],
  clients: readonly LauncherClient[],
): ServiceCatalogItem[] {
  return operations
    .map((operation): ServiceCatalogItem => {
      const meta = serviceMetaFor(operation.id);
      const readyClients = clients.filter((client) =>
        isRunnableForOperation(client, operation.id),
      ).length;
      return {
        id: operation.id,
        title: serviceDisplayTitle(operation.id, operation.label),
        description: operation.description,
        eyebrow: meta.eyebrow,
        category: meta.category,
        output: meta.output,
        icon: meta.icon,
        readyClients,
      };
    })
    .toSorted((a, b) => a.title.localeCompare(b.title, "es"));
}

/** Distinct categories present in the catalog, sorted alphabetically. */
export function serviceCategories(services: readonly ServiceCatalogItem[]): string[] {
  return [...new Set(services.map((service) => service.category))].toSorted((a, b) =>
    a.localeCompare(b, "es"),
  );
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface ServicePartitionResult {
  pinned: ServiceCatalogItem[];
  rest: ServiceCatalogItem[];
  total: number;
  allPinned: boolean;
}

/**
 * Filters by search query and category, then partitions strictly into pinned and unpinned
 * services so a pinned service never appears twice on the page.
 */
export function filterAndPartitionServices({
  services,
  query,
  category,
  pinnedIds,
}: {
  services: readonly ServiceCatalogItem[];
  query: string;
  category: string;
  pinnedIds: readonly string[];
}): ServicePartitionResult {
  const normalizedQuery = normalizeSearch(query);
  const pinnedSet = new Set(pinnedIds);

  const matching = services.filter((service) => {
    if (category !== "all" && service.category !== category) return false;
    if (!normalizedQuery) return true;
    const haystack = normalizeSearch(
      `${service.title} ${service.description} ${service.eyebrow} ${service.category} ${service.output}`,
    );
    return haystack.includes(normalizedQuery);
  });

  const pinned = matching
    .filter((service) => pinnedSet.has(service.id))
    .toSorted((a, b) => a.title.localeCompare(b.title, "es"));
  const rest = matching
    .filter((service) => !pinnedSet.has(service.id))
    .toSorted((a, b) => a.title.localeCompare(b.title, "es"));

  return {
    pinned,
    rest,
    total: matching.length,
    allPinned: matching.length > 0 && pinned.length > 0 && rest.length === 0,
  };
}

/** Parses persisted pinned service ids, removing duplicates and unknown entries. */
export function parsePinnedIds(raw: string | null, validIds: ReadonlySet<string>): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && validIds.has(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export const PIN_STORAGE_PREFIX = "arquita:pinned-services:";
export const LEGACY_PIN_STORAGE_PREFIX = "gestion-arca:pinned-services:";

export interface PinStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isPinnedStorageKey(key: string | null): boolean {
  return !key || key.startsWith(PIN_STORAGE_PREFIX) || key.startsWith(LEGACY_PIN_STORAGE_PREFIX);
}

/** Reads pinned service ids from the Arquita key, falling back to the legacy key if unset. */
export function readPinnedServicesRaw(storage: PinStorage, userId: string): string {
  try {
    const current = storage.getItem(`${PIN_STORAGE_PREFIX}${userId}`);
    if (current !== null) return current;
    return storage.getItem(`${LEGACY_PIN_STORAGE_PREFIX}${userId}`) ?? "";
  } catch {
    return "";
  }
}

/** Persists pinned service ids under the Arquita key and clears any legacy key. */
export function writePinnedServices(
  storage: PinStorage,
  userId: string,
  ids: readonly string[],
): void {
  try {
    storage.setItem(`${PIN_STORAGE_PREFIX}${userId}`, JSON.stringify(ids));
    storage.removeItem(`${LEGACY_PIN_STORAGE_PREFIX}${userId}`);
  } catch {
    // Ignore storage write errors (e.g., private browsing).
  }
}

/** Adds or removes one service id from the pinned list without mutating `current`. */
export function togglePinnedId(current: readonly string[], id: string): string[] {
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}
