import { describe, expect, it } from "vitest";

import { publicOperationIds } from "./gestion-operations.ts";
import { operationSubtitle } from "./operation-subtitles.ts";

describe("operationSubtitle", () => {
  it("gives every public operation its own short line", () => {
    for (const id of publicOperationIds()) {
      expect(operationSubtitle(id, "fallback")).not.toBe("fallback");
    }
    expect(operationSubtitle("constancia-inscripcion", "x")).toBe(
      "Un PDF por persona. Monotributistas: también la de Opción.",
    );
    expect(operationSubtitle("datos-registrales", "x")).toBe(
      "Un PDF por persona · se guarda 183 días.",
    );
  });

  it("falls back to the description for an operation without a line", () => {
    expect(operationSubtitle("unknown", "La descripción.")).toBe("La descripción.");
  });
});
