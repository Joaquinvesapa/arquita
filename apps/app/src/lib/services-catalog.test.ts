import { describe, expect, it } from "vitest";

import type { LauncherClient } from "./gestion-states.ts";
import {
  buildServiceCatalog,
  filterAndPartitionServices,
  isPinnedStorageKey,
  LEGACY_PIN_STORAGE_PREFIX,
  parsePinnedIds,
  PIN_STORAGE_PREFIX,
  readPinnedServicesRaw,
  serviceCategories,
  togglePinnedId,
  writePinnedServices,
  type ServiceCatalogItem,
} from "./services-catalog.ts";

function makeClient(over: Partial<LauncherClient> = {}): LauncherClient {
  return {
    id: "c1",
    name: "Alimentos del Sur S.A.",
    cuit: "30714829104",
    active: true,
    hasCredential: true,
    credentialStatus: "saved",
    hasRelations: false,
    relationsSyncedAt: null,
    persons: [
      {
        cuit: "30714829104",
        name: "Alimentos del Sur S.A.",
        own: true,
        hasService: true,
        registral: true,
        ccma: true,
        monotributista: false,
        monotributistaWhy: null,
        constancia: { status: "never", validUntil: null, daysLeft: null },
      },
    ],
    ...over,
  };
}

describe("buildServiceCatalog", () => {
  it("maps known public operations with metadata and counts runnable clients per service", () => {
    const clients: LauncherClient[] = [
      makeClient({ id: "c1" }),
      makeClient({
        id: "c2",
        active: false,
      }),
      makeClient({
        id: "c3",
        hasCredential: false,
        credentialStatus: "untested",
      }),
      makeClient({
        id: "c4",
        persons: [
          {
            cuit: "20123456789",
            name: "Sin Mis Comprobantes",
            own: true,
            hasService: false,
            registral: true,
            ccma: true,
            monotributista: false,
            monotributistaWhy: null,
            constancia: { status: "never", validUntil: null, daysLeft: null },
          },
        ],
      }),
    ];

    const catalog = buildServiceCatalog(
      [
        {
          id: "mis-comprobantes",
          label: "Descargar Mis Comprobantes",
          description: "Descarga comprobantes.",
        },
        {
          id: "constancia-inscripcion",
          label: "Descargar constancia de inscripción",
          description: "Descarga constancia.",
        },
      ],
      clients,
    );

    expect(catalog).toEqual([
      expect.objectContaining({
        id: "constancia-inscripcion",
        title: "Constancia de inscripción",
        eyebrow: "Sistema registral",
        category: "Padrón",
        output: "PDF oficial",
        icon: "file",
        readyClients: 2,
      }),
      expect.objectContaining({
        id: "mis-comprobantes",
        title: "Mis Comprobantes",
        eyebrow: "Mis Comprobantes",
        category: "Comprobantes",
        output: "CSV y Excel",
        icon: "sheet",
        readyClients: 1,
      }),
    ]);
  });

  it("provides sensible fallback metadata for future operations registered in @gestion-arca/arca", () => {
    const catalog = buildServiceCatalog(
      [{ id: "future-op", label: "Consultar algo", description: "Algo de ARCA." }],
      [makeClient()],
    );

    expect(catalog).toEqual([
      {
        id: "future-op",
        title: "Consultar algo",
        description: "Algo de ARCA.",
        eyebrow: "Servicio ARCA",
        category: "Otros",
        output: "Archivos de ARCA",
        icon: "grid",
        readyClients: 1,
      },
    ]);
  });
});

describe("buildServiceCatalog for CCMA (design/ccma)", () => {
  it("has its own card: «CCMA», cuenta corriente, Excel y PDF de ARCA", () => {
    const catalog = buildServiceCatalog(
      [
        {
          id: "ccma",
          label: "CCMA: cuenta corriente de monotributistas y autónomos",
          description: "Bajá la deuda de ARCA de un período.",
        },
      ],
      [makeClient({ id: "c1" }), makeClient({ id: "c2", active: false })],
    );

    expect(catalog).toEqual([
      {
        id: "ccma",
        title: "CCMA",
        description: "Bajá la deuda de ARCA de un período.",
        eyebrow: "Cuenta corriente",
        category: "Cuenta corriente",
        output: "Excel y PDF de ARCA",
        icon: "sheet",
        readyClients: 1,
      },
    ]);
  });
});

describe("filterAndPartitionServices", () => {
  const services: ServiceCatalogItem[] = [
    {
      id: "mis-comprobantes",
      title: "Mis Comprobantes",
      description: "Emitidos y recibidos en CSV y Excel.",
      eyebrow: "Mis Comprobantes",
      category: "Comprobantes",
      output: "CSV y Excel",
      icon: "sheet",
      readyClients: 12,
    },
    {
      id: "constancia-inscripcion",
      title: "Constancia de inscripción",
      description: "PDF oficial con vigencia y verificador.",
      eyebrow: "Sistema registral",
      category: "Padrón",
      output: "PDF oficial",
      icon: "file",
      readyClients: 14,
    },
    {
      id: "ccma",
      title: "CCMA",
      description: "Saldos e intereses mensuales.",
      eyebrow: "Cuenta corriente",
      category: "Cuenta corriente",
      output: "Resumen y PDF",
      icon: "grid",
      readyClients: 10,
    },
  ];

  it("places pinned services only in pinned and excludes them from rest without duplicates", () => {
    const result = filterAndPartitionServices({
      services,
      query: "",
      category: "all",
      pinnedIds: ["mis-comprobantes"],
    });

    expect(result.pinned.map((s) => s.id)).toEqual(["mis-comprobantes"]);
    expect(result.rest.map((s) => s.id)).toEqual(["ccma", "constancia-inscripcion"]);
    expect(result.total).toBe(3);
    expect(result.allPinned).toBe(false);
  });

  it("sets allPinned when every matching service is pinned", () => {
    const result = filterAndPartitionServices({
      services: services.slice(0, 2),
      query: "",
      category: "all",
      pinnedIds: ["mis-comprobantes", "constancia-inscripcion"],
    });

    expect(result.pinned).toHaveLength(2);
    expect(result.rest).toEqual([]);
    expect(result.allPinned).toBe(true);
  });

  it("filters accent-insensitively by query and by category across both partitions", () => {
    const byQuery = filterAndPartitionServices({
      services,
      query: "inscripcion",
      category: "all",
      pinnedIds: ["mis-comprobantes"],
    });
    expect(byQuery.pinned).toEqual([]);
    expect(byQuery.rest.map((s) => s.id)).toEqual(["constancia-inscripcion"]);

    const byCat = filterAndPartitionServices({
      services,
      query: "",
      category: "Comprobantes",
      pinnedIds: ["mis-comprobantes"],
    });
    expect(byCat.pinned.map((s) => s.id)).toEqual(["mis-comprobantes"]);
    expect(byCat.rest).toEqual([]);
    expect(byCat.allPinned).toBe(true);
  });

  it("returns distinct sorted categories", () => {
    expect(serviceCategories(services)).toEqual(["Comprobantes", "Cuenta corriente", "Padrón"]);
  });
});

describe("pinned storage helpers", () => {
  it("parses valid arrays, deduplicates, and drops unknown ids", () => {
    const valid = new Set(["mis-comprobantes", "constancia-inscripcion"]);
    expect(parsePinnedIds('["mis-comprobantes","mis-comprobantes","ghost"]', valid)).toEqual([
      "mis-comprobantes",
    ]);
    expect(parsePinnedIds("not json", valid)).toEqual([]);
    expect(parsePinnedIds(null, valid)).toEqual([]);
  });

  it("toggles pin membership without mutating the original array", () => {
    const start = ["mis-comprobantes"];
    expect(togglePinnedId(start, "constancia-inscripcion")).toEqual([
      "mis-comprobantes",
      "constancia-inscripcion",
    ]);
    expect(togglePinnedId(start, "mis-comprobantes")).toEqual([]);
    expect(start).toEqual(["mis-comprobantes"]);
  });

  it("reads from the new arquita key first and falls back to the legacy gestion-arca key", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    };

    expect(PIN_STORAGE_PREFIX).toBe("arquita:pinned-services:");
    expect(LEGACY_PIN_STORAGE_PREFIX).toBe("gestion-arca:pinned-services:");
    expect(readPinnedServicesRaw(storage, "u1")).toBe("");

    // Legacy value is read when the new key is absent
    map.set("gestion-arca:pinned-services:u1", '["mis-comprobantes"]');
    expect(readPinnedServicesRaw(storage, "u1")).toBe('["mis-comprobantes"]');

    // Writing persists under the new key and removes the legacy key
    writePinnedServices(storage, "u1", ["mis-comprobantes", "ccma"]);
    expect(map.get("arquita:pinned-services:u1")).toBe('["mis-comprobantes","ccma"]');
    expect(map.has("gestion-arca:pinned-services:u1")).toBe(false);
    expect(readPinnedServicesRaw(storage, "u1")).toBe('["mis-comprobantes","ccma"]');

    // Explicit empty array under the new key takes precedence over any legacy key
    map.set("gestion-arca:pinned-services:u1", '["ccma"]');
    map.set("arquita:pinned-services:u1", "[]");
    expect(readPinnedServicesRaw(storage, "u1")).toBe("[]");

    // Storage event matcher recognizes both prefixes
    expect(isPinnedStorageKey("arquita:pinned-services:u1")).toBe(true);
    expect(isPinnedStorageKey("gestion-arca:pinned-services:u1")).toBe(true);
    expect(isPinnedStorageKey("theme")).toBe(false);
    expect(isPinnedStorageKey(null)).toBe(true);
  });
});

describe("Datos registrales in the catalog", () => {
  it("shows it under Sistema registral with a PDF and counts clients with a registral person", () => {
    const person = makeClient().persons[0]!;
    const catalog = buildServiceCatalog(
      [
        {
          id: "datos-registrales",
          label: "Descargar datos registrales",
          description: "Reporte de datos registrales.",
        },
      ],
      [
        makeClient({ id: "c1" }),
        makeClient({ id: "c2", persons: [{ ...person, registral: false, hasService: true }] }),
        makeClient({ id: "c3", active: false }),
      ],
    );
    expect(catalog).toEqual([
      expect.objectContaining({
        id: "datos-registrales",
        title: "Datos registrales",
        eyebrow: "Sistema registral",
        category: "Padrón",
        output: "PDF oficial",
        icon: "file",
        readyClients: 1,
      }),
    ]);
  });
});
