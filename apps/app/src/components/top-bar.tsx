import { Badge } from "@arquita/ui/components/badge";
import { BrandMark } from "@arquita/ui/components/brand-mark";
import { SidebarTrigger } from "@arquita/ui/components/sidebar";

import { GuardedLink } from "@/components/guarded-link";
import { BreadcrumbSlot } from "@/components/shell-slot";

export type TopBarProps = {
  /** "Nombre Apellido", or "@usuario" while the profile is incomplete. */
  displayName: string;
  initials: string;
  /** Profile photo; initials are shown without it. */
  imageUrl?: string;
  /** Shows the "Perfil incompleto" pill. */
  incomplete?: boolean;
};

/**
 * Content of the shell top bar (the shell supplies the <header>): menu button and small brand on
 * narrow screens, breadcrumb slot, and who is signed in, linking to the profile.
 */
export function TopBar({ displayName, initials, imageUrl, incomplete = false }: TopBarProps) {
  return (
    <>
      <SidebarTrigger />
      <GuardedLink
        href="/"
        aria-hidden="true"
        tabIndex={-1}
        className="flex flex-none items-center gap-2.5 font-serif text-[17px] font-semibold whitespace-nowrap text-foreground no-underline lg:hidden"
      >
        <span className="grid size-8 flex-none place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
          <BrandMark />
        </span>
        {/* Phones keep only the stamp so the user chip fits. */}
        <span className="max-sm:hidden">Arquita</span>
      </GuardedLink>
      <BreadcrumbSlot />
      <div className="ml-auto flex min-w-0 items-center gap-3">
        {/* On phones the badge is dropped: the nav items and the page already ask to complete the profile. */}
        {incomplete ? (
          <Badge variant="running" className="max-sm:hidden">
            Perfil incompleto
          </Badge>
        ) : null}
        <GuardedLink
          href="/perfil"
          className="inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-full py-1 pr-3.5 pl-1 font-semibold text-foreground no-underline outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className="grid size-8 flex-none place-items-center overflow-hidden rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          >
            {imageUrl ? (
              // oxlint-disable-next-line nextjs/no-img-element -- small authenticated avatar, no optimization needed.
              <img src={imageUrl} alt="" className="size-full object-cover" />
            ) : (
              initials
            )}
          </span>
          <span className="truncate">{displayName}</span>
        </GuardedLink>
      </div>
    </>
  );
}
