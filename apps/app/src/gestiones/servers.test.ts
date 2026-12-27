import { publicOperations } from "@arquita/arca";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { gestionServers } from "./servers.ts";

describe("gestion servers", () => {
  it("has the server side of each public operation, and no other", () => {
    expect(gestionServers.map(({ id }) => id).toSorted()).toEqual(
      publicOperations()
        .map((operation) => operation.id)
        .toSorted(),
    );
  });
});
