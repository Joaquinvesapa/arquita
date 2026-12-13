"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { useUnsavedChangesGuard } from "@/components/unsaved-changes-provider";

/**
 * next/link that asks for confirmation (in-app modal) when a form has unsaved changes.
 * Use it for every in-app link that can leave a form: sidebar, top bar, breadcrumbs, "Cancelar".
 */
export function GuardedLink({ href, onNavigate, ...props }: React.ComponentProps<typeof Link>) {
  const router = useRouter();
  const { blockIfDirty } = useUnsavedChangesGuard();

  return (
    <Link
      href={href}
      onNavigate={(event) => {
        onNavigate?.(event);
        if (blockIfDirty(() => router.push(typeof href === "string" ? href : (href.href ?? "")))) {
          event.preventDefault();
        }
      }}
      {...props}
    />
  );
}
