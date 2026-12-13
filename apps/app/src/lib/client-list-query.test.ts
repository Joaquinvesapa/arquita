import { describe, expect, it } from "vitest";

import {
  clearedQuery,
  describeQuery,
  hasActiveFilters,
  parseClientListQuery,
  serializeClientListQuery,
} from "./client-list-query.ts";

describe("parseClientListQuery", () => {
  it("defaults to active clients without search or IVA filter", () => {
    expect(parseClientListQuery({})).toEqual({ search: "", status: "active", ivaCondition: null });
  });

  it("reads search, status and IVA condition", () => {
    expect(
      parseClientListQuery({ q: "  Pana ", estado: "inactivos", iva: "responsable-inscripto" }),
    ).toEqual({ search: "Pana", status: "inactive", ivaCondition: "RESPONSABLE_INSCRIPTO" });
    expect(parseClientListQuery({ estado: "todos", iva: "monotributista" })).toEqual({
      search: "",
      status: "all",
      ivaCondition: "MONOTRIBUTISTA",
    });
  });

  it("reads iva=no-aplica as the «no condition» filter", () => {
    expect(parseClientListQuery({ iva: "no-aplica" })).toEqual({
      search: "",
      status: "active",
      ivaCondition: "NONE",
    });
  });

  it("ignores unknown values and takes the first of repeated params", () => {
    expect(parseClientListQuery({ estado: "xx", iva: "yy" })).toEqual({
      search: "",
      status: "active",
      ivaCondition: null,
    });
    expect(parseClientListQuery({ q: ["a", "b"], estado: ["todos", "activos"] })).toEqual({
      search: "a",
      status: "all",
      ivaCondition: null,
    });
  });
});

describe("serializeClientListQuery", () => {
  it("omits defaults", () => {
    expect(serializeClientListQuery({ search: "", status: "active", ivaCondition: null })).toBe("");
  });

  it("round-trips non-default values", () => {
    const query = {
      search: "La Espiga",
      status: "all" as const,
      ivaCondition: "MONOTRIBUTISTA" as const,
    };
    const serialized = serializeClientListQuery(query);
    expect(serialized).toBe("q=La+Espiga&estado=todos&iva=monotributista");
    expect(parseClientListQuery(Object.fromEntries(new URLSearchParams(serialized)))).toEqual(
      query,
    );
  });
});

describe("serialize «No aplica»", () => {
  it("writes iva=no-aplica and round-trips", () => {
    const query = { search: "", status: "active" as const, ivaCondition: "NONE" as const };
    expect(serializeClientListQuery(query)).toBe("iva=no-aplica");
    expect(parseClientListQuery({ iva: "no-aplica" })).toEqual(query);
  });
});

describe("filters helpers", () => {
  it("detects filters beyond the default", () => {
    expect(hasActiveFilters({ search: "", status: "active", ivaCondition: null })).toBe(false);
    expect(hasActiveFilters({ search: "a", status: "active", ivaCondition: null })).toBe(true);
    expect(hasActiveFilters({ search: "", status: "all", ivaCondition: null })).toBe(true);
    expect(hasActiveFilters({ search: "", status: "active", ivaCondition: "MONOTRIBUTISTA" })).toBe(
      true,
    );
  });

  it("clears to Todos with no search (what the no-results button does)", () => {
    expect(clearedQuery()).toEqual({ search: "", status: "all", ivaCondition: null });
  });

  it("describes the query for the no-results state", () => {
    expect(
      describeQuery({ search: "Pana", status: "inactive", ivaCondition: "RESPONSABLE_INSCRIPTO" }),
    ).toBe("«Pana», responsables inscriptos, inactivos");
    expect(describeQuery({ search: "", status: "all", ivaCondition: "MONOTRIBUTISTA" })).toBe(
      "monotributistas",
    );
    expect(describeQuery({ search: "", status: "active", ivaCondition: null })).toBe("activos");
    expect(describeQuery({ search: "", status: "all", ivaCondition: "NONE" })).toBe(
      "sin condición IVA",
    );
    expect(hasActiveFilters({ search: "", status: "active", ivaCondition: "NONE" })).toBe(true);
  });
});
