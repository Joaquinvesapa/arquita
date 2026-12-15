import { describe, expect, it } from "vitest";

import { config } from "./proxy.ts";

const isProtected = (path: string): boolean => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("proxy matcher", () => {
  it.each([
    "/",
    "/register",
    "/clients",
    "/servicios",
    "/servicios/mis-comprobantes",
    "/gestiones",
  ])("protects %s", (path) => {
    expect(isProtected(path)).toBe(true);
  });

  it.each([
    "/login",
    "/api/auth/sign-in/username",
    "/_next/static/x.js",
    "/favicon.ico",
    "/icon.svg",
    "/apple-icon.png",
  ])("exempts %s", (path) => {
    expect(isProtected(path)).toBe(false);
  });
});
