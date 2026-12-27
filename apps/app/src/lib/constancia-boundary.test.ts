import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { constanciaStatus } from "../gestiones/constancia-inscripcion/vigencia.ts";
import { constanciaState } from "./constancias.ts";

const MAP = {
  ok: "vigente",
  soon: "vence-pronto",
  expired: "vencida",
  never: "sin-vigencia",
} as const;

// S7: the launcher and the client view compute «vence pronto» separately; they must agree.
describe("vence pronto boundary agrees in the launcher and the client view", () => {
  it.each([
    ["2026-12-27", "2026-12-27", 0],
    ["2026-12-26", "2026-12-27", -1],
    ["2027-01-03", "2026-12-27", 7],
    ["2027-01-04", "2026-12-27", 8],
    ["2028-03-06", "2028-02-28", 7],
    [null, "2026-12-27", null],
  ] as const)("%s on %s", (until, today, days) => {
    const launcher = constanciaStatus(until, today);
    const client = constanciaState(until, today);
    expect(MAP[launcher.status]).toBe(client.state);
    expect(launcher.daysLeft).toBe(days);
    expect(client.daysLeft).toBe(days);
  });
});
