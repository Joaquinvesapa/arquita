import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  checkPhases,
  credentialCheckCopy,
  credentialCheckView,
  isCheckActive,
  type CheckView,
} from "./credential-check.ts";

const credential = (
  over: Partial<Parameters<typeof credentialCheckView>[0]["credential"]> = {},
) => ({
  lastLoginOk: null,
  lastLoginAt: null,
  lastLoginError: null,
  ...over,
});

describe("credentialCheckView", () => {
  it("follows the credential when no check is running", () => {
    expect(credentialCheckView({ credential: credential(), activeCheck: null })).toBe("untested");
    expect(
      credentialCheckView({ credential: credential({ lastLoginOk: true }), activeCheck: null }),
    ).toBe("confirmed");
    expect(
      credentialCheckView({ credential: credential({ lastLoginOk: false }), activeCheck: null }),
    ).toBe("rejected");
    expect(credentialCheckView({ credential: null, activeCheck: null })).toBe("untested");
  });

  it("a recorded login error wins over an older confirmation", () => {
    for (const code of ["CAPTCHA_REQUIRED", "OTP_REQUIRED", "ACCOUNT_LOCKED"]) {
      expect(
        credentialCheckView({
          credential: credential({ lastLoginOk: true, lastLoginError: code }),
          activeCheck: null,
        }),
      ).toBe("human");
    }
    for (const code of ["ARCA_UNAVAILABLE", "BROWSER_CRASHED", "UNEXPECTED_PAGE"]) {
      expect(
        credentialCheckView({
          credential: credential({ lastLoginError: code }),
          activeCheck: null,
        }),
      ).toBe("failed");
    }
  });

  it("a running check shows its phase", () => {
    const view = (activeCheck: {
      status: "QUEUED" | "RUNNING";
      step: "WAITING" | "LOGIN" | "OPERATION" | null;
      attempts: number;
      interrupted?: boolean;
    }) =>
      credentialCheckView({
        credential: credential({ lastLoginOk: true }),
        activeCheck: { interrupted: false, ...activeCheck },
      });
    expect(view({ status: "QUEUED", step: null, attempts: 0 })).toBe("queued");
    expect(view({ status: "RUNNING", step: "WAITING", attempts: 1 })).toBe("queued");
    expect(view({ status: "RUNNING", step: "LOGIN", attempts: 1 })).toBe("login");
    expect(view({ status: "RUNNING", step: "OPERATION", attempts: 1 })).toBe("login");
    // Back in the queue after a failed attempt: pg-boss retries it.
    expect(view({ status: "QUEUED", step: null, attempts: 1 })).toBe("retrying");
    // Requeued because the worker restarted: ARCA may be fine, so it is just waiting.
    expect(view({ status: "QUEUED", step: null, attempts: 1, interrupted: true })).toBe("queued");
  });
});

describe("isCheckActive", () => {
  it("is true only while the worker has the check", () => {
    const active: CheckView[] = ["queued", "login", "retrying"];
    const idle: CheckView[] = ["untested", "confirmed", "rejected", "human", "failed"];
    for (const v of active) expect(isCheckActive(v)).toBe(true);
    for (const v of idle) expect(isCheckActive(v)).toBe(false);
  });
});

describe("credentialCheckCopy (artboard 04)", () => {
  const at = new Date("2026-12-03T14:08:00Z"); // 11:08 in Buenos Aires

  it.each([
    [
      "untested",
      "Sin probar todavía",
      "Probala ahora o se confirma sola en la primera gestión de este cliente.",
    ],
    [
      "queued",
      "Probando la clave… en espera",
      "Esperamos unos segundos entre ingresos para que ARCA no nos tome como un robot. Puede tardar hasta 2 minutos.",
    ],
    [
      "login",
      "Probando la clave… ingresando a ARCA",
      "Estamos entrando a ARCA con el CUIT y la clave guardados.",
    ],
    [
      "confirmed",
      "Confirmada · ARCA la aceptó el 03/12/2026 11:08",
      "Se usa solo para entrar a ARCA en tus gestiones.",
    ],
    [
      "rejected",
      "Rechazada por ARCA el 03/12/2026 11:08",
      "ARCA dice que el CUIT o la clave no son correctos. Cargá la clave nueva.",
    ],
    [
      "human",
      "ARCA pidió una verificación manual",
      "Pidió un captcha o el token de seguridad. Ingresá a ARCA desde tu navegador con este CUIT y después volvé a probar.",
    ],
    [
      "retrying",
      "ARCA no está respondiendo",
      "No pudimos confirmar la clave. Lo reintentamos solos en unos minutos.",
    ],
    [
      "failed",
      "No pudimos confirmar la clave",
      "ARCA no respondió o mostró una pantalla inesperada. Probá de nuevo más tarde.",
    ],
  ] as const)("%s", (view, title, description) => {
    expect(credentialCheckCopy(view, at)).toEqual({ title, description });
  });
});

describe("checkPhases", () => {
  it("maps each view to the three phases En espera / Ingresando a ARCA / Resultado", () => {
    expect(checkPhases("queued")).toEqual(["now", "todo", "todo"]);
    expect(checkPhases("login")).toEqual(["done", "now", "todo"]);
    expect(checkPhases("confirmed")).toEqual(["done", "done", "done"]);
    expect(checkPhases("rejected")).toEqual(["done", "done", "bad"]);
    expect(checkPhases("human")).toEqual(["done", "bad", "todo"]);
    expect(checkPhases("retrying")).toEqual(["done", "bad", "todo"]);
    expect(checkPhases("failed")).toEqual(["done", "bad", "todo"]);
  });
});

describe("browser bundle", () => {
  it("does not import @gestion-arca/arca, whose index pulls Node-only modules", () => {
    // credential-check.ts is imported by a client component: anything it imports reaches the
    // browser bundle, and next dev fails on node:timers/promises (pacing.ts).
    const source = readFileSync(new URL("./credential-check.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/from "@gestion-arca\/arca"/);
  });
});
