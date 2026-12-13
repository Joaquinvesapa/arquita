"use client";

import { createPortal } from "react-dom";

import { GuardedLink } from "@/components/guarded-link";
import { useBreadcrumbSlot } from "@/components/shell-slot";

export type BreadcrumbItem = { label: string; href?: string };

function Trail({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Ruta" className={className}>
      <ol className="flex flex-wrap items-center gap-x-1.5">
        {items.map((item, index) => (
          <li key={item.label} className="flex items-center gap-1.5">
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {item.href ? (
              <GuardedLink
                href={item.href}
                className="rounded-sm underline-offset-2 hover:underline"
              >
                {item.label}
              </GuardedLink>
            ) : (
              <span aria-current="page" className="[overflow-wrap:anywhere]">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Breadcrumb trail; the last item is the current page. Links ask before leaving a dirty form.
 * Below 1024px it renders inline at the top of the page; from 1024px up it is portaled into the
 * top bar. Only one copy is displayed at a time (the other is `display: none`).
 */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  const slot = useBreadcrumbSlot();
  return (
    <>
      <Trail items={items} className="mb-2.5 text-sm text-muted-foreground lg:hidden" />
      {slot
        ? createPortal(
            <Trail items={items} className="truncate text-sm text-muted-foreground" />,
            slot,
          )
        : null}
    </>
  );
}
