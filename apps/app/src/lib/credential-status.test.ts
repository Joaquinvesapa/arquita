import { describe, expect, it } from "vitest";

import { CREDENTIAL_STATUS_LABELS, credentialStatus } from "./credential-status.ts";

describe("credentialStatus", () => {
  it("maps lastLoginOk to the key state", () => {
    expect(credentialStatus(null)).toBe("untested");
    expect(credentialStatus(undefined)).toBe("untested");
    expect(credentialStatus(true)).toBe("saved");
    expect(credentialStatus(false)).toBe("rejected");
  });

  it("has the labels shown in the screens", () => {
    expect(CREDENTIAL_STATUS_LABELS).toEqual({
      untested: "Sin probar",
      saved: "Confirmada",
      rejected: "Rechazada por ARCA",
    });
  });
});
