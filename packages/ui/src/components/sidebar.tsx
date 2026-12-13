"use client";

import { cn } from "@gestion-arca/ui/lib/utils";
import { Menu, X } from "lucide-react";
import * as React from "react";

/** Viewports at or above this width show the sidebar as a fixed column. */
const WIDE_QUERY = "(min-width: 1024px)";

type SidebarContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  panelId: string;
};

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

function useSidebar(): SidebarContextValue {
  const ctx = React.useContext(SidebarContext);
  if (!ctx) throw new Error("Sidebar components must be rendered inside <Sidebar>");
  return ctx;
}

type SidebarProps = {
  /** Brand link; shown in the top-left cell (wide) and in the drawer head (narrow). */
  brand: React.ReactNode;
  /** Content of the top bar. Include a <SidebarTrigger /> (visible only on narrow screens). */
  topBar: React.ReactNode;
  /** Page content, rendered inside the scrolling <main id="contenido">. */
  content: React.ReactNode;
  /** Navigation and footer: SidebarNav, SidebarFooter. */
  children: React.ReactNode;
  "aria-label"?: string;
};

/**
 * Single centered frame: brand and top bar on the first row, navigation and content on the
 * second. Below 1024px the navigation becomes a left drawer opened from <SidebarTrigger />.
 */
function Sidebar({
  brand,
  topBar,
  content,
  children,
  "aria-label": ariaLabel = "Navegación",
}: SidebarProps) {
  const [open, setOpenState] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const panelId = React.useId();

  // Set when the drawer is dismissed (Esc, close button, backdrop): focus goes back to the trigger.
  const restoreFocus = React.useRef(false);

  const setOpen = React.useCallback((next: boolean) => {
    restoreFocus.current = !next;
    setOpenState(next);
  }, []);

  React.useEffect(() => {
    if (open) {
      closeRef.current?.focus();
    } else if (restoreFocus.current) {
      // After the commit: the trigger lives in the top bar, which is inert while the drawer is open.
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (open && event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  React.useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    function onChange(event: MediaQueryListEvent) {
      if (event.matches) setOpenState(false);
    }
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const value = React.useMemo(
    () => ({ open, setOpen, triggerRef, panelId }),
    [open, setOpen, panelId],
  );

  function onPanelClick(event: React.MouseEvent<HTMLElement>) {
    if (open && event.target instanceof Element && event.target.closest("a[href]")) {
      setOpenState(false);
    }
  }

  return (
    <SidebarContext.Provider value={value}>
      <div className="sh-outer">
        <div className="sh-frame">
          <div className="sh-brand-cell" inert={open}>
            {brand}
          </div>
          <header className="sh-top" aria-label="Barra superior" inert={open}>
            {topBar}
          </header>
          {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events -- delegated close for links inside the drawer; links are the interactive elements. */}
          <aside
            id={panelId}
            className="sh-side"
            data-open={open}
            aria-label={ariaLabel}
            onClick={onPanelClick}
          >
            <div className="sh-drawer-head">
              {brand}
              <button
                ref={closeRef}
                type="button"
                className="sh-icon-btn"
                aria-label="Cerrar menú"
                onClick={() => setOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            {children}
          </aside>
          <main id="contenido" className="sh-main" inert={open}>
            {content}
          </main>
        </div>
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- pointer-only backdrop; Esc and the close button are the keyboard paths. */}
        <div
          className="sh-scrim"
          data-open={open}
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      </div>
    </SidebarContext.Provider>
  );
}

/** "Menú" button for the top bar; visible only on narrow screens. */
function SidebarTrigger({
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children" | "onClick">) {
  const { open, setOpen, triggerRef, panelId } = useSidebar();
  return (
    <button
      ref={triggerRef}
      type="button"
      className={cn("sh-menu-btn", className)}
      aria-controls={panelId}
      aria-expanded={open}
      onClick={() => setOpen(true)}
      {...props}
    >
      <Menu aria-hidden="true" />
      <span>Menú</span>
    </button>
  );
}

/** Brand text next to the stamp. */
function SidebarLabel({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={className} {...props} />;
}

function SidebarNav({ className, ...props }: React.ComponentProps<"nav">) {
  return <nav className={cn("sb-nav", className)} {...props} />;
}

function SidebarList({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={className} {...props} />;
}

function SidebarGroupLabel({ children }: { children: React.ReactNode }) {
  return <div className="sb-group">{children}</div>;
}

type SidebarItemProps = {
  icon: React.ReactNode;
  label: string;
  /** Without href the item is a plain button (or disabled when `disabled`). */
  href?: string;
  /** Not available yet: not a link, exposed as a disabled link, shows "Próximamente". */
  disabled?: boolean;
  /** Text under the label of a disabled item. Defaults to "Próximamente". */
  disabledHint?: string;
  active?: boolean;
  /** Small muted number at the end (e.g. clients). */
  count?: React.ReactNode;
  /** Pill at the end (e.g. "1 en curso"). */
  badge?: React.ReactNode;
  /** Dot over the icon. */
  live?: boolean;
  /** Link component, e.g. next/link. Defaults to <a>. */
  linkComponent?: React.ElementType;
  onClick?: React.MouseEventHandler<HTMLElement>;
};

function SidebarItem({
  icon,
  label,
  href,
  disabled = false,
  disabledHint = "Próximamente",
  active = false,
  count,
  badge,
  live = false,
  linkComponent,
  onClick,
}: SidebarItemProps) {
  const body = (
    <>
      <span className="sb-icon" aria-hidden="true">
        {icon}
        {live ? <span className="sb-dot" /> : null}
      </span>
      <span className="sb-text">
        <span>{label}</span>
        {disabled ? <span className="sb-soon">{disabledHint}</span> : null}
      </span>
      {count != null ? <span className="sb-count tabular-nums">{count}</span> : null}
      {badge != null ? <span className="sb-live tabular-nums">{badge}</span> : null}
    </>
  );

  if (disabled) {
    return (
      <li>
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an <a> without href is invalid and is not exposed as a link; role+aria-disabled is the disabled-link pattern. */}
        <div role="link" aria-disabled="true" className="sb-item">
          {body}
        </div>
      </li>
    );
  }

  if (href) {
    const Link = linkComponent ?? "a";
    return (
      <li>
        <Link
          href={href}
          className="sb-item"
          aria-current={active ? "page" : undefined}
          onClick={onClick}
        >
          {body}
        </Link>
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        className="sb-item"
        aria-current={active ? "page" : undefined}
        onClick={onClick}
      >
        {body}
      </button>
    </li>
  );
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("sb-foot", className)} {...props} />;
}

/** Button shaped like a nav item, for footer actions (theme toggle). */
function SidebarButton({
  icon,
  label,
  ...props
}: { icon: React.ReactNode; label: string } & Omit<React.ComponentProps<"button">, "children">) {
  return (
    <button type="button" className="sb-item" {...props}>
      <span className="sb-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="sb-text">
        <span>{label}</span>
      </span>
    </button>
  );
}

// Icons for the app shell, re-exported so apps do not need their own lucide-react dependency.
export {
  CircleAlert,
  Folder,
  History,
  Info,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Play,
  SlidersHorizontal,
  Trash2,
  Upload,
  User,
  Users,
} from "lucide-react";

export {
  Sidebar,
  SidebarButton,
  SidebarFooter,
  SidebarGroupLabel,
  SidebarItem,
  SidebarLabel,
  SidebarList,
  SidebarNav,
  SidebarTrigger,
};
