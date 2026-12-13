"use client";

import { LogOut, SidebarButton } from "@gestion-arca/ui/components/sidebar";
import * as React from "react";

import { signOutAction } from "@/app/actions";
import { useUnsavedChangesGuard } from "@/components/unsaved-changes-provider";

/** "Cerrar sesión" sidebar item; asks for confirmation when a form has unsaved changes. */
export function SignOutItem() {
  const { blockIfDirty } = useUnsavedChangesGuard();
  const [, startTransition] = React.useTransition();

  function signOut() {
    startTransition(() => signOutAction());
  }

  return (
    <SidebarButton
      icon={<LogOut />}
      label="Cerrar sesión"
      onClick={() => {
        if (!blockIfDirty(signOut)) signOut();
      }}
    />
  );
}
