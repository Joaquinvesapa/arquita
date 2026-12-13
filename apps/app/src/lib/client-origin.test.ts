import { describe, expect, it } from "vitest";

import {
  clientCreateHref,
  clientEditHref,
  clientReturnHref,
  parseClientOrigin,
} from "./client-origin.ts";

describe("parseClientOrigin", () => {
  it("accepts ficha and lista", () => {
    expect(parseClientOrigin("ficha")).toBe("ficha");
    expect(parseClientOrigin("lista")).toBe("lista");
  });

  it("takes the first value of a repeated param", () => {
    expect(parseClientOrigin(["lista", "ficha"])).toBe("lista");
  });

  it.each([undefined, "", "FICHA", "otro", "/clientes", " lista", [], ["x", "lista"]])(
    "rejects %j",
    (value) => {
      expect(parseClientOrigin(value)).toBeUndefined();
    },
  );
});

describe("hrefs", () => {
  it("builds the edit href with the origin", () => {
    expect(clientEditHref("abc", "lista")).toBe("/clientes/abc/editar?desde=lista");
    expect(clientEditHref("abc", "ficha")).toBe("/clientes/abc/editar?desde=ficha");
  });

  it("builds the create href without origin", () => {
    expect(clientCreateHref()).toBe("/clientes/nuevo");
  });
});

describe("clientReturnHref", () => {
  it("edit from the view returns to the view", () => {
    expect(clientReturnHref({ mode: "edit", id: "abc", origin: "ficha" })).toBe("/clientes/abc");
  });

  it("edit from the list returns to the list", () => {
    expect(clientReturnHref({ mode: "edit", id: "abc", origin: "lista" })).toBe("/clientes");
  });

  it("edit without origin defaults to the view", () => {
    expect(clientReturnHref({ mode: "edit", id: "abc" })).toBe("/clientes/abc");
    expect(clientReturnHref({ mode: "edit", id: "abc", origin: undefined })).toBe("/clientes/abc");
  });

  it("create returns to the list", () => {
    expect(clientReturnHref({ mode: "create" })).toBe("/clientes");
  });
});
