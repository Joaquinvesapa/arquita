import { describe, expect, it } from "vitest";

import { planRelationsFailure, planRelationsSync, SYNC_RELATIONS_OPERATION } from "./relations.ts";

const NOW = new Date("2026-12-03T12:00:00Z");

describe("planRelationsSync", () => {
  it("upserts every representee, keeps the unlisted out and marks the sync", () => {
    const plan = planRelationsSync(
      "client-1",
      {
        loginCuit: "20111111112",
        representees: [
          { cuit: "20143923410", name: "NEGRINI", services: ["Mis Comprobantes"] },
          { cuit: "27160336922", name: null, services: [] },
        ],
      },
      NOW,
    );
    expect(plan.upserts).toEqual([
      {
        where: { clientId_cuit: { clientId: "client-1", cuit: "20143923410" } },
        create: {
          clientId: "client-1",
          cuit: "20143923410",
          name: "NEGRINI",
          services: ["Mis Comprobantes"],
        },
        update: { name: "NEGRINI", services: ["Mis Comprobantes"] },
      },
      {
        // A null name never overwrites a name already stored.
        where: { clientId_cuit: { clientId: "client-1", cuit: "27160336922" } },
        create: { clientId: "client-1", cuit: "27160336922", name: null, services: [] },
        update: { services: [] },
      },
    ]);
    expect(plan.deleteWhere).toEqual({
      clientId: "client-1",
      cuit: { notIn: ["20143923410", "27160336922"] },
    });
    expect(plan.clientUpdate).toEqual({ relationsSyncedAt: NOW, relationsSyncError: null });
  });

  it("deletes every representee when ARCA lists none", () => {
    const plan = planRelationsSync("c", { loginCuit: "20111111112", representees: [] }, NOW);
    expect(plan.upserts).toEqual([]);
    expect(plan.deleteWhere).toEqual({ clientId: "c", cuit: { notIn: [] } });
  });

  it("rejects a result that is not the operation's shape", () => {
    expect(() => planRelationsSync("c", { representees: [{ cuit: "1" }] }, NOW)).toThrow(/cuit/);
    expect(() => planRelationsSync("c", null, NOW)).toThrow(/expected object/);
  });
});

describe("planRelationsFailure", () => {
  it("records only the error code and keeps the last good read", () => {
    expect(planRelationsFailure("UNEXPECTED_PAGE")).toEqual({
      relationsSyncError: "UNEXPECTED_PAGE",
    });
    expect(planRelationsFailure(undefined)).toEqual({ relationsSyncError: "INTERNAL" });
  });
});

it("targets the sync-relations operation id", () => {
  expect(SYNC_RELATIONS_OPERATION).toBe("sync-relations");
});
