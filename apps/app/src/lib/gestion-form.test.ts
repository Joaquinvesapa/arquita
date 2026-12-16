import { describe, expect, it } from "vitest";

import {
  BLOCK_MESSAGES,
  LAUNCHER_BLOCK_MESSAGES,
  blockReason,
  buildPersons,
  estimateSeconds,
  formatEstimate,
  holdsMisComprobantes,
  kindsFor,
  selectAllRunnable,
  setClientSelected,
  setPersonSelected,
  summarizeSelection,
  type FormClient,
} from "./gestion-form.ts";

const OWN = "20284561237";
const REP_OK = "30715984326";
const REP_NO = "30716200154";

function client(over: Partial<FormClient> = {}): FormClient {
  return {
    id: "c1",
    name: "Martín Gutiérrez",
    cuit: OWN,
    active: true,
    hasCredential: true,
    credentialStatus: "saved",
    hasRelations: true,
    relationsSyncedAt: "2026-11-28T12:00:00.000Z",
    persons: buildPersons({ name: "Martín Gutiérrez", cuit: OWN, hasRelations: true }, [
      { cuit: REP_NO, name: "Sucesión de Hugo Gutiérrez", services: ["Libro de IVA Digital"] },
      { cuit: REP_OK, name: "Fideicomiso Los Aromos", services: ["Mis Comprobantes"] },
    ]),
    ...over,
  };
}

describe("blockReason", () => {
  it("lets an active client with a clave that ARCA did not reject run", () => {
    expect(blockReason(client())).toBeNull();
    expect(blockReason(client({ credentialStatus: "untested" }))).toBeNull();
  });

  it("explains inactive, missing and rejected claves, in that order", () => {
    expect(blockReason(client({ active: false, hasCredential: false }))).toBe("inactive");
    expect(blockReason(client({ hasCredential: false, credentialStatus: "untested" }))).toBe(
      "no-key",
    );
    expect(blockReason(client({ credentialStatus: "rejected" }))).toBe("rejected");
    expect(BLOCK_MESSAGES.rejected).toBe(
      "ARCA rechazó su clave fiscal. Cargá la clave nueva en su ficha.",
    );
  });

  it("shortens the missing-clave line in the launcher only", () => {
    expect(LAUNCHER_BLOCK_MESSAGES["no-key"]).toBe("Cargá su clave en la ficha.");
    expect(LAUNCHER_BLOCK_MESSAGES.rejected).toBe(BLOCK_MESSAGES.rejected);
    expect(LAUNCHER_BLOCK_MESSAGES.inactive).toBe(BLOCK_MESSAGES.inactive);
    expect(BLOCK_MESSAGES["no-key"]).toBe(
      "Todavía no tiene clave fiscal. Cargala en su ficha para poder entrar a ARCA.",
    );
  });
});

describe("holdsMisComprobantes", () => {
  it("matches the ARCA service name ignoring case and spacing", () => {
    expect(holdsMisComprobantes(["Mis Comprobantes"])).toBe(true);
    expect(holdsMisComprobantes([" mis  comprobantes "])).toBe(true);
    expect(holdsMisComprobantes(["Libro de IVA Digital"])).toBe(false);
    expect(holdsMisComprobantes([])).toBe(false);
  });
});

describe("buildPersons", () => {
  it("puts the own person first, then the represented ones with their service flag", () => {
    const persons = client().persons;
    expect(persons.map((p) => p.cuit)).toEqual([OWN, REP_OK, REP_NO]);
    expect(persons[0]).toMatchObject({ own: true, hasService: true, name: "Martín Gutiérrez" });
    expect(persons[1]).toMatchObject({ own: false, hasService: true });
    expect(persons[2]).toMatchObject({ own: false, hasService: false });
  });

  it("names a represented person without name by its CUIT and ignores a copy of the own CUIT", () => {
    const persons = buildPersons({ name: "A", cuit: OWN, hasRelations: true }, [
      { cuit: REP_OK, name: null, services: ["Mis Comprobantes"] },
      { cuit: OWN, name: "Duplicada", services: ["Mis Comprobantes"] },
    ]);
    expect(persons).toHaveLength(2);
    expect(persons[1]?.name).toBe("CUIT 30-71598432-6");
  });
});

describe("buildPersons without the relations check", () => {
  it("offers only the own person, even with stored representees", () => {
    const persons = buildPersons({ name: "Martín", cuit: OWN, hasRelations: false }, [
      { cuit: REP_OK, name: "Fideicomiso Los Aromos", services: ["Mis Comprobantes"] },
    ]);
    expect(persons).toEqual([{ cuit: OWN, name: "Martín", own: true, hasService: true }]);
  });
});

describe("selection", () => {
  it("selecting a client picks its own person only", () => {
    expect(setClientSelected({}, client(), true)).toEqual({ c1: [OWN] });
  });

  it("never selects a client that cannot run", () => {
    expect(setClientSelected({}, client({ active: false }), true)).toEqual({});
  });

  it("deselecting a client removes it", () => {
    expect(setClientSelected({ c1: [OWN, REP_OK] }, client(), false)).toEqual({});
  });

  it("adds and removes persons, dropping the client when none is left", () => {
    const c = client();
    let selection = setClientSelected({}, c, true);
    selection = setPersonSelected(selection, c, REP_OK, true);
    expect(selection).toEqual({ c1: [OWN, REP_OK] });
    selection = setPersonSelected(selection, c, OWN, false);
    selection = setPersonSelected(selection, c, REP_OK, false);
    expect(selection).toEqual({});
  });

  it("refuses a person without the service or one that is not the client's", () => {
    const c = client();
    expect(setPersonSelected({}, c, REP_NO, true)).toEqual({});
    expect(setPersonSelected({}, c, "20111111112", true)).toEqual({});
  });

  it("selectAllRunnable keeps existing person choices and skips blocked clients", () => {
    const a = client();
    const b = client({ id: "c2", cuit: "30712345671", persons: [], active: false });
    const d = client({
      id: "c3",
      cuit: "27352109873",
      persons: buildPersons({ name: "S", cuit: "27352109873", hasRelations: false }, []),
    });
    expect(selectAllRunnable({ c1: [OWN, REP_OK] }, [a, b, d])).toEqual({
      c1: [OWN, REP_OK],
      c3: ["27352109873"],
    });
  });
});

describe("summary and estimate", () => {
  it("counts clients, persons and jobs", () => {
    const summary = summarizeSelection({ c1: [OWN, REP_OK], c2: ["30712345671"] });
    expect(summary).toEqual({ clients: 2, persons: 3 });
  });

  it("uses the accepted provisional formula", () => {
    // (clientes - 1) * 45-120 s + 15-40 s per person per tipo
    expect(estimateSeconds({ clients: 3, persons: 4, kinds: 2 })).toEqual({
      low: 2 * 45 + 4 * 2 * 15,
      high: 2 * 120 + 4 * 2 * 40,
    });
    expect(estimateSeconds({ clients: 0, persons: 0, kinds: 2 })).toBeNull();
  });

  it("formats the estimate in minutes and hours", () => {
    expect(formatEstimate({ low: 20, high: 50 }, { clients: 1, persons: 1, kinds: 1 })).toBe(
      "menos de 1 minuto",
    );
    expect(formatEstimate({ low: 210, high: 560 }, { clients: 3, persons: 4, kinds: 2 })).toBe(
      "4 min a 9 min",
    );
    expect(formatEstimate({ low: 3600, high: 7500 }, { clients: 40, persons: 40, kinds: 2 })).toBe(
      "1 h a 2 h 05 min",
    );
  });

  it("maps the tipo choice to the operation kinds", () => {
    expect(kindsFor("emitidos")).toEqual(["emitidos"]);
    expect(kindsFor("recibidos")).toEqual(["recibidos"]);
    expect(kindsFor("ambos")).toEqual(["emitidos", "recibidos"]);
  });
});
