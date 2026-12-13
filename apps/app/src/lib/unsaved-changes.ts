/** Pure state of the unsaved-changes guard (the React wiring lives in the provider). */
export type GuardState = {
  /** A form on screen has changes that are not saved. */
  dirty: boolean;
  /** Where the changes are, for the dialog copy: "tu perfil", "este cliente"… */
  where: string;
  /** The "¿Salir sin guardar?" dialog is open. */
  open: boolean;
};

export const initialGuardState: GuardState = { dirty: false, where: "", open: false };

export function setDirty(state: GuardState, dirty: boolean, where: string): GuardState {
  return { dirty, where, open: dirty ? state.open : false };
}

/** Asks to leave: `proceed` is true when nothing is pending, otherwise the dialog opens. */
export function requestLeave(state: GuardState): { state: GuardState; proceed: boolean } {
  if (!state.dirty) return { state, proceed: true };
  return { state: { ...state, open: true }, proceed: false };
}

export function closeDialog(state: GuardState): GuardState {
  return { ...state, open: false };
}

export function shouldWarnOnUnload(state: GuardState): boolean {
  return state.dirty;
}
