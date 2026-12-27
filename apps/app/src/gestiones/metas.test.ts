import { publicOperations } from "@arquita/arca";
import { describe, expect, it } from "vitest";

import { PHASE_LABELS } from "@/lib/gestion-states";
import { makeClient } from "@/test/launcher-client";

import { canUse, gestionMeta, gestionMetas, phaseLabel } from "./metas.ts";

describe("gestion metas", () => {
  it("has one meta for each public operation, and no other", () => {
    expect(gestionMetas.map((meta) => meta.id).toSorted()).toEqual(
      publicOperations()
        .map((operation) => operation.id)
        .toSorted(),
    );
  });

  it("gives each one its own line under the launcher title", () => {
    for (const { id, subtitle } of gestionMetas) {
      expect(subtitle).not.toBe("");
      expect(gestionMeta(id, "label", "fallback").subtitle).toBe(subtitle);
    }
  });

  it("falls back to the label and the description for an operation without a meta", () => {
    expect(gestionMeta("unknown", "La operación", "La descripción.")).toMatchObject({
      id: "unknown",
      title: "La operación",
      subtitle: "La descripción.",
    });
  });

  it("keeps the common label of a phase without an operation", () => {
    expect(phaseLabel("down")).toBe("Descargando");
    expect(phaseLabel("done")).toBe(PHASE_LABELS.done);
  });

  it("uses a person only in the gestiones the server allowed", () => {
    const person = { ...makeClient().persons[0]!, gestiones: ["ccma"] };
    expect(gestionMetas.filter(({ id }) => canUse(person, id)).map(({ id }) => id)).toEqual([
      "ccma",
    ]);
    // An operation without a meta takes anyone.
    expect(canUse(person, "unknown")).toBe(true);
  });
});
