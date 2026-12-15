"use client";

import { ArrowLeft } from "@arquita/ui/components/icons";
import { cn } from "@arquita/ui/lib/utils";

import { GuardedLink } from "@/components/guarded-link";

/**
 * Back arrow left of a nested page's title. It goes to the parent route (never history.back)
 * and keeps the unsaved-changes guard through GuardedLink.
 */
export function BackLink({
  href,
  label,
  className,
}: {
  href: string;
  /** Accessible name and tooltip, e.g. "Volver a Clientes". */
  label: string;
  className?: string;
}) {
  return (
    <GuardedLink
      href={href}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-9 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-5",
        className,
      )}
    >
      <ArrowLeft aria-hidden="true" />
    </GuardedLink>
  );
}
