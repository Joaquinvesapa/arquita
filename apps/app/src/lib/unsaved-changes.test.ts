import { describe, expect, it } from "vitest";

import {
  closeDialog,
  initialGuardState,
  requestLeave,
  setDirty,
  shouldWarnOnUnload,
} from "./unsaved-changes.ts";

describe("unsaved changes guard", () => {
  it("starts clean and closed", () => {
    expect(initialGuardState).toEqual({ dirty: false, where: "", open: false });
  });

  it("lets navigation proceed when clean", () => {
    const result = requestLeave(initialGuardState);
    expect(result.proceed).toBe(true);
    expect(result.state.open).toBe(false);
  });

  it("blocks navigation and opens the dialog when dirty", () => {
    const dirty = setDirty(initialGuardState, true, "tu perfil");
    const result = requestLeave(dirty);
    expect(result.proceed).toBe(false);
    expect(result.state).toEqual({ dirty: true, where: "tu perfil", open: true });
  });

  it("closing the dialog keeps the form dirty", () => {
    const open = requestLeave(setDirty(initialGuardState, true, "este cliente")).state;
    expect(closeDialog(open)).toEqual({ dirty: true, where: "este cliente", open: false });
  });

  it("becoming clean closes the dialog and keeps the last label", () => {
    const open = requestLeave(setDirty(initialGuardState, true, "tu perfil")).state;
    expect(setDirty(open, false, "tu perfil")).toEqual({
      dirty: false,
      where: "tu perfil",
      open: false,
    });
  });

  it("warns on unload only while dirty", () => {
    expect(shouldWarnOnUnload(initialGuardState)).toBe(false);
    expect(shouldWarnOnUnload(setDirty(initialGuardState, true, "tu perfil"))).toBe(true);
  });
});
