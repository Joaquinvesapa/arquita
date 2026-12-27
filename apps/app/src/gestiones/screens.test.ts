import { publicOperations } from "@arquita/arca";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { gestionScreens } from "./screens.ts";

describe("gestion screens", () => {
  it("has the screens of each public operation, and no other", () => {
    expect(gestionScreens.map(({ id }) => id).toSorted()).toEqual(
      publicOperations()
        .map((operation) => operation.id)
        .toSorted(),
    );
  });
});
