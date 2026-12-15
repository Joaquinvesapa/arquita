"use client";

import { SidebarButton } from "@arquita/ui/components/sidebar";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";

function subscribeNoop(): () => void {
  return () => {};
}

/** Sidebar-styled button: "Modo oscuro" when light, "Modo claro" when dark. */
function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // The resolved theme is unknown on the server: render the light label until mounted.
  const mounted = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const dark = mounted && resolvedTheme === "dark";
  return (
    <SidebarButton
      icon={dark ? <Sun /> : <Moon />}
      label={dark ? "Modo claro" : "Modo oscuro"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    />
  );
}

export { ThemeToggle };
