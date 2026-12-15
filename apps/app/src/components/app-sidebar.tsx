"use client";

import { BrandMark } from "@arquita/ui/components/brand-mark";
import {
  Folder,
  History,
  LayoutDashboard,
  LayoutGrid,
  Sidebar,
  SidebarFooter,
  SidebarGroupLabel,
  SidebarItem,
  SidebarLabel,
  SidebarList,
  SidebarNav,
  SlidersHorizontal,
  User,
  Users,
} from "@arquita/ui/components/sidebar";
import { ThemeToggle } from "@arquita/ui/components/theme-toggle";
import { usePathname } from "next/navigation";

import { GuardedLink } from "@/components/guarded-link";
import { ShellSlotProvider } from "@/components/shell-slot";
import { SignOutItem } from "@/components/sign-out-item";

type AppSidebarProps = {
  /** Top bar content (the shell renders the <header>). */
  topBar: React.ReactNode;
  /** Profile not completed yet: every item except "Mi perfil" is disabled (S2). */
  incomplete?: boolean;
  /** Count of currently active (queued or running) public runs, shown as a pill on Gestiones. */
  activeGestiones?: number;
  children: React.ReactNode;
};

export function AppSidebar({
  topBar,
  incomplete = false,
  activeGestiones = 0,
  children,
}: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <ShellSlotProvider>
      <Sidebar
        brand={
          <GuardedLink href="/" className="sb-brand">
            <span className="sb-stamp" aria-hidden="true">
              <BrandMark />
            </span>
            <SidebarLabel>Arquita</SidebarLabel>
          </GuardedLink>
        }
        topBar={topBar}
        content={children}
      >
        <SidebarNav aria-label="Principal">
          <SidebarList>
            <SidebarItem
              icon={<LayoutDashboard />}
              label="Panel"
              href="/"
              linkComponent={GuardedLink}
              active={pathname === "/"}
              disabled={incomplete}
              disabledHint="Completá tu perfil"
            />
            <SidebarItem
              icon={<Users />}
              label="Clientes"
              href="/clientes"
              linkComponent={GuardedLink}
              active={pathname === "/clientes" || pathname.startsWith("/clientes/")}
              disabled={incomplete}
              disabledHint="Completá tu perfil"
            />
            <SidebarItem
              icon={<LayoutGrid />}
              label="Servicios"
              href="/servicios"
              linkComponent={GuardedLink}
              active={pathname === "/servicios" || pathname.startsWith("/servicios/")}
              disabled={incomplete}
              disabledHint="Completá tu perfil"
            />
            <SidebarItem
              icon={<History />}
              label="Gestiones"
              href="/gestiones"
              linkComponent={GuardedLink}
              active={pathname === "/gestiones" || pathname.startsWith("/gestiones/")}
              badge={activeGestiones > 0 ? activeGestiones : undefined}
              disabled={incomplete}
              disabledHint="Completá tu perfil"
            />
            <SidebarItem icon={<Folder />} label="Archivos" disabled />
          </SidebarList>
          <SidebarGroupLabel>Estudio</SidebarGroupLabel>
          <SidebarList>
            <SidebarItem
              icon={<User />}
              label="Mi perfil"
              href="/perfil"
              linkComponent={GuardedLink}
              active={pathname === "/perfil"}
            />
            <SidebarItem icon={<SlidersHorizontal />} label="Configuración" disabled />
          </SidebarList>
        </SidebarNav>
        <SidebarFooter>
          <ThemeToggle />
          <SignOutItem />
        </SidebarFooter>
      </Sidebar>
    </ShellSlotProvider>
  );
}
