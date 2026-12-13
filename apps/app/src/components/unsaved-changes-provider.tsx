"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogIcon,
  AlertDialogTitle,
  TriangleAlert,
} from "@gestion-arca/ui/components/alert-dialog";
import * as React from "react";

import {
  closeDialog,
  initialGuardState,
  requestLeave,
  setDirty,
  shouldWarnOnUnload,
  type GuardState,
} from "@/lib/unsaved-changes";

type UnsavedChangesContextValue = {
  /** Called by forms (through useUnsavedChanges) to say whether they have unsaved changes. */
  setGuard: (dirty: boolean, where: string) => void;
  /**
   * Returns false when nothing is pending (the caller just continues). Otherwise opens the
   * dialog, returns true, and runs `proceed` only if the user picks "Salir sin guardar".
   */
  blockIfDirty: (proceed: () => void) => boolean;
};

const UnsavedChangesContext = React.createContext<UnsavedChangesContextValue | null>(null);

export function useUnsavedChangesGuard(): UnsavedChangesContextValue {
  const ctx = React.useContext(UnsavedChangesContext);
  if (!ctx) throw new Error("useUnsavedChangesGuard must be used inside <UnsavedChangesProvider>");
  return ctx;
}

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const stateRef = React.useRef<GuardState>(initialGuardState);
  const [state, setState] = React.useState<GuardState>(initialGuardState);
  const pendingRef = React.useRef<(() => void) | null>(null);

  const update = React.useCallback((next: GuardState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const setGuard = React.useCallback(
    (dirty: boolean, where: string) => {
      if (!dirty) pendingRef.current = null;
      update(setDirty(stateRef.current, dirty, where));
    },
    [update],
  );

  const blockIfDirty = React.useCallback(
    (proceed: () => void) => {
      const result = requestLeave(stateRef.current);
      if (result.proceed) return false;
      pendingRef.current = proceed;
      update(result.state);
      return true;
    },
    [update],
  );

  const dismiss = React.useCallback(() => {
    pendingRef.current = null;
    update(closeDialog(stateRef.current));
  }, [update]);

  const leave = React.useCallback(() => {
    const proceed = pendingRef.current;
    pendingRef.current = null;
    // The user chose to discard: also drop the browser prompt, which a hard navigation would show.
    update(setDirty(stateRef.current, false, stateRef.current.where));
    proceed?.();
  }, [update]);

  // Closing or reloading the tab can only use the browser's own prompt.
  const warnOnUnload = shouldWarnOnUnload(state);
  React.useEffect(() => {
    if (!warnOnUnload) return undefined;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [warnOnUnload]);

  const value = React.useMemo(() => ({ setGuard, blockIfDirty }), [setGuard, blockIfDirty]);

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      <AlertDialog open={state.open} onOpenChange={(open) => (open ? undefined : dismiss())}>
        <AlertDialogContent>
          <AlertDialogIcon>
            <TriangleAlert aria-hidden="true" />
          </AlertDialogIcon>
          <AlertDialogTitle>¿Salir sin guardar?</AlertDialogTitle>
          <AlertDialogDescription>
            Tenés cambios sin guardar en <b>{state.where}</b>. Si salís ahora, se pierden.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={leave}>
              Salir sin guardar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </UnsavedChangesContext.Provider>
  );
}
