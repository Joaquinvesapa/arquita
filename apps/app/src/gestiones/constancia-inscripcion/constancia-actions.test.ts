import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn<() => Promise<{ id: string } | null>>(),
  launchGestion: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  redirect: vi.fn<(url: string) => never>((url) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  revalidatePath: vi.fn<(path: string) => void>(),
}));

vi.mock("@/lib/session", () => ({
  getSessionUser: mocks.getSessionUser,
  profileComplete: () => true,
}));
vi.mock("@/lib/gestiones", () => ({ launchGestion: mocks.launchGestion }));
vi.mock("@/lib/queue", () => ({ enqueueOperationJob: "enqueue-stub" }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { requestConstanciasAction } from "./constancia-actions.ts";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("requestConstanciasAction", () => {
  it("rejects without a session and launches nothing", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const result = await requestConstanciasAction({ clientId: "c1", cuits: ["20284561237"] });
    expect(result).toEqual({ ok: false, error: "Tu sesión venció. Volvé a iniciar sesión." });
    expect(mocks.launchGestion).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("passes the exact payload to launchGestion and redirects to the created gestión", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u1" });
    mocks.launchGestion.mockResolvedValue({ ok: true, runId: "run9", jobs: 2, notQueued: 0 });
    await expect(
      requestConstanciasAction({ clientId: "c1", cuits: ["20284561237", "30715849302"] }),
    ).rejects.toThrow("NEXT_REDIRECT:/gestiones/run9");
    expect(mocks.launchGestion).toHaveBeenCalledExactlyOnceWith(
      "u1",
      {
        operation: "constancia-inscripcion",
        targets: [{ clientId: "c1", cuits: ["20284561237", "30715849302"] }],
      },
      "enqueue-stub",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/gestiones");
  });

  it("returns the launcher's error without redirecting", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u1" });
    mocks.launchGestion.mockResolvedValue({ ok: false, error: "Cliente inactivo." });
    const result = await requestConstanciasAction({ clientId: "c1", cuits: ["20284561237"] });
    expect(result).toEqual({ ok: false, error: "Cliente inactivo." });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rejects malformed input before launching", async () => {
    mocks.getSessionUser.mockResolvedValue({ id: "u1" });
    const inputs = [null, {}, { clientId: "", cuits: ["1"] }, { clientId: "c1", cuits: [] }];
    const results = await Promise.all(inputs.map((raw) => requestConstanciasAction(raw)));
    for (const result of results) {
      expect(result).toEqual({
        ok: false,
        error: "No pudimos pedir la constancia. Probá de nuevo.",
      });
    }
    expect(mocks.launchGestion).not.toHaveBeenCalled();
  });
});
