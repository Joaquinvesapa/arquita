"use client";

import * as React from "react";

import { useUnsavedChangesGuard } from "@/components/unsaved-changes-provider";

/**
 * Registers a form as having unsaved changes while `isDirty` is true.
 * `where` completes "Tenés cambios sin guardar en <where>": "tu perfil", "este cliente"…
 */
export function useUnsavedChanges(isDirty: boolean, where: string): void {
  const { setGuard } = useUnsavedChangesGuard();
  React.useEffect(() => {
    setGuard(isDirty, where);
    return () => setGuard(false, where);
  }, [isDirty, where, setGuard]);
}
