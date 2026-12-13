"use client";

import * as React from "react";

type ShellSlotContextValue = {
  breadcrumbSlot: HTMLElement | null;
  setBreadcrumbSlot: (element: HTMLElement | null) => void;
};

const ShellSlotContext = React.createContext<ShellSlotContextValue | null>(null);

/** Lets pages place their breadcrumb in the top bar (wide screens) without prop drilling. */
export function ShellSlotProvider({ children }: { children: React.ReactNode }) {
  const [breadcrumbSlot, setBreadcrumbSlot] = React.useState<HTMLElement | null>(null);
  const value = React.useMemo(() => ({ breadcrumbSlot, setBreadcrumbSlot }), [breadcrumbSlot]);
  return <ShellSlotContext.Provider value={value}>{children}</ShellSlotContext.Provider>;
}

/** The element Breadcrumb portals into; visible only from 1024px up. */
export function useBreadcrumbSlot(): HTMLElement | null {
  return React.useContext(ShellSlotContext)?.breadcrumbSlot ?? null;
}

/** Top-bar slot for the breadcrumb. Empty (and hidden) when the page has none. */
export function BreadcrumbSlot() {
  const ctx = React.useContext(ShellSlotContext);
  const setSlot = ctx?.setBreadcrumbSlot;
  return <div ref={setSlot} className="hidden min-w-0 empty:hidden lg:block" />;
}
